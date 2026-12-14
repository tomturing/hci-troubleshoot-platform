"""Bounded file readers. Do not load a multi-GB full dump into RAM."""
import mmap
import struct
import uuid
from pathlib import Path

class FormatError(ValueError):
    pass

class Reader:
    def __init__(self, path):
        self.file = open(path, 'rb')
        try:
            if not self.file.seek(0, 2):
                raise FormatError('empty file')
            self.data = mmap.mmap(self.file.fileno(), 0, access=mmap.ACCESS_READ)
        except Exception:
            self.file.close()
            raise
    def __enter__(self): return self
    def __exit__(self, *args):
        self.data.close()
        self.file.close()
    def read(self, offset, size):
        if offset < 0 or size < 0 or offset + size > len(self.data):
            raise FormatError(f'truncated/out-of-range at {offset:#x}, size {size}')
        return self.data[offset:offset+size]
    def unpack(self, fmt, offset):
        return struct.unpack(fmt, self.read(offset, struct.calcsize(fmt)))
    def u32(self, offset): return self.unpack('<I', offset)[0]

class SummaryMemory:
    """Physical/virtual reader for legacy x64 Windows DumpType=2 summaries."""
    PAGE_SIZE = 0x1000

    def __init__(self, reader):
        self.reader = reader
        self.summary_offset = 0x2000
        if reader.read(self.summary_offset, 8) != b'SDMPDUMP':
            raise FormatError('missing SDMPDUMP summary header')
        self.header_size = reader.u32(self.summary_offset + 12)
        self.bitmap_bits = reader.u32(self.summary_offset + 16)
        self.present_pages = reader.u32(self.summary_offset + 20)
        self.bitmap_offset = self.summary_offset + 0x28
        bitmap_size = (self.bitmap_bits + 7) // 8
        if self.bitmap_bits == 0 or self.bitmap_bits > 0x10000000:
            raise FormatError('invalid summary bitmap size')
        if self.header_size <= self.bitmap_offset + bitmap_size or self.header_size > len(reader.data):
            raise FormatError('invalid summary header size')
        self.bitmap = reader.read(self.bitmap_offset, bitmap_size)
        if sum(b.bit_count() for b in self.bitmap) != self.present_pages:
            raise FormatError('summary bitmap page count mismatch')
        self._prefix = [0]
        for value in self.bitmap:
            self._prefix.append(self._prefix[-1] + value.bit_count())
        self.dtb = reader.unpack('<Q', 16)[0] & ~0xFFF

    def _page_file_offset(self, pfn):
        byte_index, bit_index = divmod(pfn, 8)
        if byte_index >= len(self.bitmap) or not (self.bitmap[byte_index] & (1 << bit_index)):
            raise FormatError(f'physical page {pfn:#x} is not present in summary dump')
        page_index = self._prefix[byte_index] + (self.bitmap[byte_index] & ((1 << bit_index) - 1)).bit_count()
        return self.header_size + page_index * self.PAGE_SIZE

    def read_physical(self, address, size):
        out = bytearray()
        while size:
            page_offset = address & (self.PAGE_SIZE - 1)
            take = min(size, self.PAGE_SIZE - page_offset)
            out.extend(self.reader.read(self._page_file_offset(address // self.PAGE_SIZE) + page_offset, take))
            address += take
            size -= take
        return bytes(out)

    def _physical_u64(self, address):
        return struct.unpack('<Q', self.read_physical(address, 8))[0]

    def virtual_to_physical(self, address):
        table = self.dtb
        for shift in (39, 30, 21, 12):
            entry = self._physical_u64(table + (((address >> shift) & 0x1FF) * 8))
            if not entry & 1:
                raise FormatError(f'虚拟地址 {address:#x} 的页表项不存在')
            if shift in (30, 21) and entry & (1 << 7):
                mask = 0x000FFFFFC0000000 if shift == 30 else 0x000FFFFFFFE00000
                return (entry & mask) | (address & ((1 << shift) - 1))
            table = entry & 0x000FFFFFFFFFF000
        return table | (address & 0xFFF)

    def read_virtual(self, address, size):
        out = bytearray()
        while size:
            physical = self.virtual_to_physical(address)
            take = min(size, self.PAGE_SIZE - (physical & (self.PAGE_SIZE - 1)))
            out.extend(self.read_physical(physical, take))
            address += take
            size -= take
        return bytes(out)

    def read_virtual_u64(self, address):
        return struct.unpack('<Q', self.read_virtual(address, 8))[0]

    def modules(self, module_list):
        """Walk _KLDR_DATA_TABLE_ENTRY64 and recover loaded module identities."""
        modules, seen = [], set()
        current = self.read_virtual_u64(module_list)
        for _ in range(4096):
            if current == module_list or current in seen:
                break
            seen.add(current)
            base = self.read_virtual_u64(current + 48)
            size = struct.unpack('<I', self.read_virtual(current + 64, 4))[0]
            name_length = struct.unpack('<H', self.read_virtual(current + 88, 2))[0]
            name_buffer = self.read_virtual_u64(current + 96)
            if name_length > 4096 or name_length % 2 or not name_buffer:
                raise FormatError('invalid kernel module name')
            name = basename(self.read_virtual(name_buffer, name_length).decode('utf-16-le', 'replace'))
            timestamp = struct.unpack('<I', self.read_virtual(current + 128, 4))[0]
            module = {'name': name, 'base': hex(base), 'size': size, 'timestamp': timestamp,
                      'pe_id': f'{timestamp:08X}{size:x}'}
            try:
                header = self.read_virtual(base, 0x1000)
                nt = struct.unpack_from('<I', header, 0x3C)[0]
                if header[:2] != b'MZ' or header[nt:nt + 4] != b'PE\0\0':
                    raise FormatError('模块不是 PE 文件')
                opt = nt + 24
                magic = struct.unpack_from('<H', header, opt)[0]
                dd = {0x10B: 96, 0x20B: 112}.get(magic)
                if dd is None:
                    raise FormatError('不支持的模块可选头')
                image_timestamp = struct.unpack_from('<I', header, nt + 8)[0]
                image_size = struct.unpack_from('<I', header, opt + 56)[0]
                module['timestamp'] = image_timestamp
                module['size'] = image_size
                module['pe_id'] = f'{image_timestamp:08X}{image_size:x}'
                debug_rva, debug_size = struct.unpack_from('<II', header, opt + dd + 48)
                if debug_size < 28:
                    raise FormatError('模块没有 CodeView 目录')
                debug = self.read_virtual(base + debug_rva, 28)
                typ, data_size, raw_rva = struct.unpack_from('<III', debug, 12)
                if typ != 2 or data_size < 24:
                    raise FormatError('模块没有 RSDS CodeView 记录')
                module.update(codeview(self.read_virtual(base + raw_rva, data_size)))
            except (FormatError, struct.error) as exc:
                module['symbol_gap'] = str(exc)
            modules.append(module)
            current = self.read_virtual_u64(current)
        return modules

def basename(value):
    name = value.replace('\\', '/').rsplit('/', 1)[-1]
    if not name or name in ('.', '..') or any(c not in 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-+' for c in name):
        raise FormatError('不安全的符号文件名')
    return name

def codeview(data):
    if len(data) < 25 or data[:4] != b'RSDS':
        raise FormatError('仅支持 RSDS/PDB 7.0 CodeView；NB10 为已知缺口')
    guid = uuid.UUID(bytes_le=data[4:20]).hex.upper()
    age = struct.unpack_from('<I', data, 20)[0]
    name = basename(data[24:].split(b'\0', 1)[0].decode('utf-8', 'replace'))
    return {'pdb_name': name, 'guid': guid, 'age': age, 'pdb_id': guid + f'{age:X}', 'breakpad_id': guid + f'{age:x}'}

def inspect_dump(path):
    with Reader(path) as r:
        magic = r.read(0, min(8, len(r.data)))
        result = {'path': str(path), 'size': len(r.data), 'modules': [], 'limitations': []}
        if magic[:4] == b'\x7fELF':
            if len(r.data) < 64 or r.read(4, 1) != b'\x02' or r.read(5, 1) != b'\x01':
                raise FormatError('unsupported ELF memory image class or byte order')
            elf_type, machine = r.unpack('<HH', 16)
            phoff = r.unpack('<Q', 32)[0]
            phentsize, phnum = r.unpack('<HH', 54)
            if elf_type != 4 or machine != 62 or phentsize < 56 or phnum > 4096:
                raise FormatError('unsupported ELF core architecture')
            segments = []
            for i in range(phnum):
                off = phoff + i * phentsize
                typ, flags, fileoff, vaddr, paddr, filesz, memsz, align = r.unpack('<IIQQQQQQ', off)
                if typ != 1 or filesz == 0:
                    continue
                r.read(fileoff, filesz)
                segments.append({'physical_start': hex(paddr), 'file_offset': hex(fileoff),
                                 'size': filesz})
            if not segments:
                raise FormatError('ELF core has no loadable memory segments')
            result.update(format='elf-memory', architecture='amd64', dump_kind='qemu-elf-memory',
                          elf_type='ET_CORE', segments=segments)
            result['limitations'].extend([
                'This is an ELF guest-memory container, not a Windows MDMP/PAGEDU64 file. Windows module and PDB identity discovery requires an ELF-aware memory engine.',
                'The current report does not infer a Windows OS version from ELF strings.'
            ])
            return result
        if magic[:4] == b'MDMP':
            _, version, count, directory, checksum, timestamp, flags = r.unpack('<4sIIIIIQ', 0)
            if version & 0xffff != 0xa793: raise FormatError('unsupported minidump version')
            if count > 65536: raise FormatError('excessive streams')
            result.update(format='minidump', architecture='unknown', flags=flags,
                          dump_kind='user-full-memory' if flags & 2 else 'user-minidump')
            streams = {}
            for i in range(count):
                kind, size, offset = r.unpack('<III', directory + i*12)
                if offset + size > len(r.data): raise FormatError('stream outside file')
                if kind == 0: continue  # UnusedStream slots may repeat in real Windows dumps.
                if kind in streams: raise FormatError('duplicate stream')
                streams[kind] = (offset, size)
            if 7 in streams:
                o, n = streams[7]
                if n < 32: raise FormatError('short system info')
                arch, = r.unpack('<H', o)
                major, minor, build, platform = r.unpack('<IIII', o+8)
                result.update(architecture={0:'x86',9:'amd64'}.get(arch, 'unsupported'),
                              os={'major':major, 'minor':minor, 'build':build, 'platform':platform})
            if 6 in streams:
                o, n = streams[6]
                if n < 168: raise FormatError('short exception stream')
                tid = r.u32(o)
                code, exflags, record, address = r.unpack('<IIQQ', o+8)
                result['exception'] = {'thread_id':tid, 'code':hex(code), 'address':hex(address), 'flags':exflags}
            if 4 in streams:
                o, n = streams[4]
                num = r.u32(o)
                if num > 100000 or 4+108*num > n: raise FormatError('invalid module count')
                for i in range(num):
                    m = o+4+i*108
                    base, size, check, stamp, name_rva = r.unpack('<QIIII', m)
                    slen = r.u32(name_rva)
                    if slen > 65536 or slen % 2: raise FormatError('invalid module name')
                    name = basename(r.read(name_rva+4, slen).decode('utf-16-le', 'replace'))
                    mod = {'name':name, 'base':hex(base), 'size':size, 'timestamp':stamp,
                           'pe_id':f'{stamp:08X}{size:x}'}
                    cvsize, cvrva = r.unpack('<II', m+76)
                    if cvsize:
                        if cvsize > 65536: raise FormatError('CodeView 大小超限')
                        try: mod.update(codeview(r.read(cvrva, cvsize)))
                        except FormatError as e: mod['symbol_gap'] = str(e)
                    else: mod['symbol_gap'] = '无 CodeView 标识'
                    result['modules'].append(mod)
            return result
        if magic in (b'PAGEDUMP', b'PAGEDU64'):
            x64 = magic == b'PAGEDU64'
            r.read(0, 8192 if x64 else 4096)
            machine = r.u32(48 if x64 else 32)
            expected = 0x8664 if x64 else 0x14c
            if machine != expected: raise FormatError('header/machine mismatch')
            dt = r.u32(3992 if x64 else 3976)
            code = r.u32(56 if x64 else 40)
            params = r.unpack('<4Q' if x64 else '<4I', 64 if x64 else 44)
            result.update(format='kernel', architecture='amd64' if x64 else 'x86', dump_type=dt,
                dump_kind={1:'complete',2:'kernel',4:'small',5:'bitmap',6:'bitmap-kernel',8:'bitmap-complete',9:'active',10:'bitmap-active'}.get(dt,'unknown'),
                os={'major':r.u32(8), 'build':r.u32(12)},
                bugcheck={'code':hex(code), 'parameters':[hex(x) for x in params]})
            if x64 and dt == 2:
                try:
                    summary = SummaryMemory(r)
                    result['modules'] = summary.modules(r.unpack('<Q', 32)[0])
                    result['summary'] = {'header_size': summary.header_size,
                                         'bitmap_bits': summary.bitmap_bits,
                                         'present_pages': summary.present_pages,
                                         'directory_table_base': hex(summary.dtb)}
                    result['limitations'].append('DumpType=2 summary pages are readable locally; engine-level stack and root-cause analysis still requires a compatible kernel engine.')
                except FormatError as exc:
                    result['limitations'].append(f'摘要模块提取失败：{exc}')
            else:
                result['limitations'].append('仅凭头部转储类型无法确定是活动系统还是崩溃现场；内核模块资源提取需要引擎或用户提供的 PE 文件。')
            return result
        raise FormatError('未知的转储签名：裸内存与旧式非 MDMP 用户转储需要单独的导入器')

def inspect_pe(path):
    with Reader(path) as r:
        if r.read(0,2) != b'MZ': raise FormatError('not PE')
        nt = r.u32(0x3c)
        if r.read(nt,4) != b'PE\0\0': raise FormatError('bad PE signature')
        machine, count, stamp, _, _, optsize, _ = r.unpack('<HHIIIHH', nt+4)
        opt = nt+24
        magic, = r.unpack('<H', opt)
        dd = {0x10b:96,0x20b:112}.get(magic)
        if dd is None or optsize < dd+56: raise FormatError('unsupported optional header')
        size = r.u32(opt+56)
        hdrsize = r.u32(opt+60)
        sections = []
        if count > 1024: raise FormatError('excessive sections')
        for i in range(count):
            s = opt+optsize+i*40
            vs, va, rawsize, raw = r.unpack('<IIII',s+8)
            sections.append((va, rawsize, raw))
        def offset(rva, n):
            if rva < hdrsize and rva+n <= hdrsize: return rva
            for va, sz, raw in sections:
                if va <= rva and rva+n <= va+sz: return raw+rva-va
            raise FormatError('unmapped PE RVA')
        result = {'name':basename(Path(path).name),'architecture':{0x14c:'x86',0x8664:'amd64'}.get(machine,'unsupported'),
                  'timestamp':stamp,'size':size,'pe_id':f'{stamp:08X}{size:x}'}
        debugrva, debugsize = r.unpack('<II', opt+dd+48)
        if debugsize:
            if debugsize > 28*4096 or debugsize % 28: raise FormatError('bad debug directory')
            off = offset(debugrva,debugsize)
            for i in range(debugsize//28):
                typ, n, addr, raw = r.unpack('<IIII',off+i*28+12)
                if typ == 2:
                    if n > 65536: raise FormatError('CodeView 大小超限')
                    result.update(codeview(r.read(raw,n))); break
        return result

def inspect_pdb(path):
    """MSF 7 stream #1 identity, independent of file name and dump_syms."""
    with Reader(path) as r:
        if r.read(0,32) != b'Microsoft C/C++ MSF 7.00\r\n\x1aDS\0\0\0':
            raise FormatError('unsupported PDB format (MSF 2/NB10 not supported)')
        block, free, blocks, directory_size, reserved, blockmap = r.unpack('<6I',32)
        if block not in (512,1024,2048,4096,8192) or blocks*block > len(r.data): raise FormatError('invalid MSF geometry')
        if directory_size > 64*1024*1024: raise FormatError('MSF directory too large')
        num = (directory_size+block-1)//block
        if num*4 > block: raise FormatError('multi-page MSF block map not supported')
        ids = r.unpack('<'+'I'*num,blockmap*block)
        directory = b''.join(r.read(i*block,block) for i in ids)[:directory_size]
        if len(directory)<4: raise FormatError('short MSF directory')
        count, = struct.unpack_from('<I',directory)
        if count < 2 or count > 100000 or 4+count*4 > len(directory): raise FormatError('bad MSF stream count')
        sizes = struct.unpack_from('<'+'I'*count,directory,4)
        pos=4+count*4
        wanted={1,3} if count>3 else {1}
        stream_ids={}
        for i, size in enumerate(sizes):
            n=0 if size==0xffffffff else (size+block-1)//block
            if pos+4*n > len(directory):
                if i in wanted: raise FormatError('short stream directory')
                break
            ids=struct.unpack_from('<'+'I'*n,directory,pos);pos+=4*n
            if i in wanted: stream_ids[i]=(size,ids)
        if 1 not in stream_ids: raise FormatError('missing PDB info')
        info=b''.join(r.read(j*block,block) for j in stream_ids[1][1][:1])
        version, signature, age = struct.unpack_from('<III',info)
        guid=uuid.UUID(bytes_le=info[12:28]).hex.upper()
        if 3 in stream_ids and stream_ids[3][0]>=12 and stream_ids[3][1]:
            dbi=b''.join(r.read(j*block,block) for j in stream_ids[3][1][:1])
            if struct.unpack_from('<I',dbi)[0]==0xFFFFFFFF:
                age=struct.unpack_from('<I',dbi,8)[0]
        return {'guid':guid,'age':age,'pdb_id':guid+f'{age:X}'}
