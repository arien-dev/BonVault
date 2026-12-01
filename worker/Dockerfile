FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-deu tesseract-ocr-eng poppler-utils libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY worker/requirements.txt ./requirements.txt
COPY worker/requirements-paddle.txt ./requirements-paddle.txt
ARG INSTALL_PADDLEOCR=false
RUN if [ "$INSTALL_PADDLEOCR" = "true" ]; then pip install --no-cache-dir -r requirements-paddle.txt; else pip install --no-cache-dir -r requirements.txt; fi
COPY worker/main.py ./main.py
EXPOSE 8080
CMD ["python", "main.py"]
