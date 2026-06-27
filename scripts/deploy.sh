#!/bin/bash
# Script hỗ trợ Deploy nhanh trên Server/VPS

# Đảm bảo script luôn chạy từ thư mục gốc của Backend
cd "$(dirname "$0")/.."

ENV_TYPE=$1

if [ "$ENV_TYPE" == "staging" ]; then
    echo "🚀 Deploying to STAGING environment..."
    docker compose --env-file .env.staging -f docker-compose.yml -f docker-compose.staging.yml up -d --build
    echo "✅ Staging Deployment Successful!"
    
elif [ "$ENV_TYPE" == "prod" ]; then
    echo "🚀 Deploying to PRODUCTION environment..."
    docker compose --env-file .env.prod -f docker-compose.yml -f docker-compose.prod.yml up -d --build
    echo "✅ Production Deployment Successful!"
    
else
    echo "❌ Lỗi: Vui lòng cung cấp môi trường deploy!"
    echo "👉 Cách dùng: ./deploy.sh [staging|prod]"
    exit 1
fi
