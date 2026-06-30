# SƠ ĐỒ TRIỂN KHAI HỆ THỐNG (DEPLOYMENT TOPOLOGY)

*(Tài liệu này đóng vai trò quan trọng trong việc thiết kế hạ tầng DevOps và thuyết minh kiến trúc vật lý cho dự án)*

## 1. Môi trường triển khai (Environments)
Hệ thống FINDKIDS CHORE được thiết kế để chạy trên 3 môi trường:
- **Local / Development:** Sử dụng Docker Compose để spin-up Postgres, Redis, MongoDB ở máy dev.
- **Staging / UAT:** (Đang cập nhật - Có thể dùng VPS giá rẻ + Docker Swarm).
- **Production:** Kiến trúc Cloud-Native AWS / Google Cloud.

## 2. Kiến trúc Topology Đề xuất (Production)

```mermaid
graph TD
    Client[Mobile App / Web App] -->|HTTPS / WSS| LoadBalancer(Load Balancer / NGINX)
    
    subgraph "DMZ (Public Subnet)"
        LoadBalancer
    end

    subgraph "Private Subnet 1 (Core Services)"
        API[NestJS Core API - Cung cấp REST/GraphQL/Socket]
        Worker[NestJS Worker - Xử lý Cronjob & Queue]
        LoadBalancer -->|Phân tải| API
    end

    subgraph "Private Subnet 2 (AI Services - GPU Enabled)"
        FastAPI[FastAPI Python - YOLOv8 Model]
        API <-->|gRPC (HTTP/2)| FastAPI
    end

    subgraph "Data Storage Subnet"
        PG[(PostgreSQL - Core DB)]
        Mongo[(MongoDB - AI Logs/Chat)]
        Redis[(Redis - Caching & BullMQ)]
        
        API --> PG
        API --> Mongo
        API --> Redis
        Worker --> PG
        Worker --> Redis
    end
```

## 3. Quản trị CI/CD
- Sử dụng **GitHub Actions** để tự động chạy Unit Tests, Linting.
- Tự động Build Docker Image và Push lên **Docker Hub** / **AWS ECR** khi có push vào nhánh `main`.
