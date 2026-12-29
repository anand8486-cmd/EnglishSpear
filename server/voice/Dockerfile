# Tutor voice server (Kokoro). The voice model is saved inside, so it starts without downloading anything.
FROM python:3.12-slim
RUN useradd --create-home voice
WORKDIR /app
RUN pip install --no-cache-dir torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
USER voice
ENV HF_HOME=/home/voice/models PYTHONUNBUFFERED=1
COPY app.py .
RUN python -c "import app"
ENV HF_HUB_OFFLINE=1
CMD ["python", "app.py"]
