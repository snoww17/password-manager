FROM node:24-alpine AS site
WORKDIR /app
COPY preview.mjs assets.mjs handler.mjs ./
COPY drizzle ./drizzle
COPY docs ./docs
ENV HOST=0.0.0.0 PORT=4197
EXPOSE 4197
CMD ["node", "preview.mjs"]

FROM python:3.12-slim AS manager
WORKDIR /app/manager
COPY manager/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY manager/app.py manager/models.py manager/entry_images.py manager/schema.sql ./
COPY docs /app/docs
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
