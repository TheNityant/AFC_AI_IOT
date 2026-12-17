FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt requirements-oil-rf.txt ./
RUN pip install --no-cache-dir -r requirements.txt -r requirements-oil-rf.txt && useradd -m afc
COPY main.py oil_rf.py ./
USER afc
ENV PORT=8000
EXPOSE 8000
CMD ["sh","-c","exec uvicorn main:app --host 0.0.0.0 --port ${PORT}"]
