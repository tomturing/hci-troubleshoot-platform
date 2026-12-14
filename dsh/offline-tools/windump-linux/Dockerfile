FROM --platform=linux/amd64 python:3.12.12-slim-bookworm@sha256:593bd06efe90efa80dc4eee3948be7c0fde4134606dd40d8dd8dbcade98e669c
WORKDIR /app
COPY tools.lock.json /app/
COPY vendor /app/vendor
COPY scripts/install_tools.py /app/scripts/install_tools.py
RUN python scripts/install_tools.py && pip install --no-index --find-links=/app/vendor volatility3==2.28.2 pefile==2024.8.26 && rm -rf /app/vendor
COPY windump /app/windump
ENV PYTHONPATH=/app PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOME=/tmp
USER 65534:65534
ENTRYPOINT ["python", "-m", "windump"]
CMD ["--help"]
