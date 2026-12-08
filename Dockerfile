FROM python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-kor poppler-utils libreoffice-writer libreoffice-calc libreoffice-impress fonts-noto-cjk && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.lock pyproject.toml ./
RUN --mount=type=cache,target=/root/.cache/pip PIP_NO_CACHE_DIR=0 pip install --no-deps --index-url https://download.pytorch.org/whl/cpu torch==2.15.0+cpu && PIP_NO_CACHE_DIR=0 pip install -r requirements.lock
COPY scripts/download_ocr_models.py /tmp/download_ocr_models.py
RUN python /tmp/download_ocr_models.py --target /opt/dropmyinfo-ocr && rm /tmp/download_ocr_models.py
COPY backend ./backend
COPY scripts ./scripts
RUN pip install --no-deps . && useradd --uid 1000 --create-home app && mkdir -p /data/originals/tmp /data/artifacts /data/backups /data/credentials /models /tmp/work && chown -R app:app /data /models /tmp/work
USER 1000:1000
EXPOSE 8000
CMD ["python","-m","dropmyinfo.bootstrap.api"]
