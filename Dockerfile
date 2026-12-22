FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend ./backend
COPY frontend ./frontend
COPY run.py .

ENV PORT=7860
EXPOSE 7860

CMD ["python", "run.py", "--host", "0.0.0.0", "--port", "7860"]
