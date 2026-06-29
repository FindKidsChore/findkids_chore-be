# Cơ Chế Pessimistic Locking trong Giao Dịch Sao (Stars)

## 1. Vấn đề (Race Condition)
Trong một hệ thống nơi Trẻ em có thể sử dụng điểm (Sao - Stars) để mua vật phẩm trong Shop, hoặc chuyển Sao cho người khác, việc xử lý nhiều request tới cùng một lúc có thể dẫn đến **Race Condition**.
Ví dụ:
- Số dư hiện tại: 500 Sao.
- Vật phẩm A giá 500 Sao.
- Trẻ em ấn liên tục vào nút Mua Hàng 10 lần trong cùng 1 giây (hoặc dùng tool gửi request đồng thời).
- Cả 10 request đều đọc DB và thấy số dư là 500 (đủ điều kiện).
- Cả 10 request cùng trừ 500 Sao -> Kết quả: Bé nhận 10 vật phẩm nhưng số dư có thể bị sai, hoặc tệ nhất là bị âm.

## 2. Giải pháp: Pessimistic Locking
Chúng ta sử dụng cơ chế **Pessimistic Locking (Khóa bi quan)** ở cấp độ Database (PostgreSQL).

Cụ thể, sử dụng câu lệnh raw SQL:
`SELECT ... FOR UPDATE`

Câu lệnh này sẽ khóa (lock) dòng dữ liệu của User trong database ở đầu Transaction. Bất kỳ request nào khác đến sau muốn đọc/ghi dòng dữ liệu này đều phải đứng chờ cho đến khi Transaction hiện tại kết thúc (Commit hoặc Rollback).

## 3. Cách thức triển khai (Implementation)
### A. Trong ShopService (buyItem)
```typescript
return this.prisma.$transaction(async (tx) => {
  // 1. Lock User Row
  const lockedUsers = await tx.$queryRaw<...>`
    SELECT id, "starBalance", role FROM "User" 
    WHERE id = ${kidId} AND "familyId" = ${familyId}
    FOR UPDATE
  `;
  
  // 2. Validate Balance
  if (user.starBalance < item.price) throw Error('Not enough stars');
  
  // 3. Update Balance
  await tx.user.update({ ... decrement price ... });
  
  // 4. Update Inventory
  // 5. Transaction Commit (Release Lock)
});
```

### B. Trong LedgerService (transferStars)
Khi chuyển sao giữa 2 User, để tránh **Deadlock** (Người A chuyển cho B, đồng thời B chuyển cho A), chúng ta phải luôn Lock các rows theo một thứ tự cố định (ví dụ: Sort ID theo thứ tự từ điển).

```typescript
// Sort IDs to prevent deadlock
const sortedIds = [senderId, receiverId].sort();

const lockedUsers = await tx.$queryRaw<...>`
  SELECT id, "starBalance" FROM "User" 
  WHERE id IN (${Prisma.join(sortedIds)}) 
  FOR UPDATE
`;
```

## 4. Ưu điểm và Nhược điểm
- **Ưu điểm:** Độ tin cậy tuyệt đối (100% ACID), đảm bảo không bao giờ có lỗi logic liên quan đến tiền/sao. Dễ triển khai với PostgreSQL.
- **Nhược điểm:** Làm giảm Throughput (Thông lượng) của hệ thống vì các request phải chờ đợi nhau. Tuy nhiên, với domain ứng dụng Gia Đình, số lượng request đồng thời trên 1 User là cực kỳ nhỏ, nên nhược điểm này gần như không đáng kể.
