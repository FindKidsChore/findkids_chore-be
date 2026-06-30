/**
 * Script này mô phỏng Race Condition để kiểm tra Pessimistic Locking
 * trong quá trình Mua đồ hoặc Chuyển sao.
 * Cần chạy ứng dụng NestJS trước, sau đó chạy script này.
 */
const axios = require('axios');

const API_URL = 'http://localhost:3000/api/v1';

async function testRaceCondition() {
  console.log('--- BẮT ĐẦU TEST RACE CONDITION ---');

  // Lưu ý: Cần thay thế Token và ID bằng dữ liệu thật trong DB
  const kidToken = 'YOUR_KID_JWT_TOKEN_HERE';
  const itemId = 'YOUR_SHOP_ITEM_ID_HERE'; // Vật phẩm giá 500 sao
  const numberOfRequests = 10; // Gửi đồng thời 10 request

  console.log(`Gửi đồng thời ${numberOfRequests} request mua vật phẩm...`);

  const requests = [];
  for (let i = 0; i < numberOfRequests; i++) {
    requests.push(
      axios.post(
        `${API_URL}/shop/${itemId}/buy`,
        {},
        {
          headers: { Authorization: `Bearer ${kidToken}` },
        }
      ).then(res => ({ status: res.status, data: res.data }))
       .catch(err => ({ status: err.response?.status, error: err.response?.data?.message }))
    );
  }

  const results = await Promise.all(requests);
  
  let successCount = 0;
  let failCount = 0;

  results.forEach((res, index) => {
    if (res.status === 201) {
      successCount++;
      console.log(`[Request ${index + 1}] THÀNH CÔNG! Đã mua vật phẩm.`);
    } else {
      failCount++;
      console.log(`[Request ${index + 1}] THẤT BẠI: ${res.error}`);
    }
  });

  console.log('--- KẾT QUẢ ---');
  console.log(`Số request thành công: ${successCount}`);
  console.log(`Số request thất bại: ${failCount}`);
  
  if (successCount === 1) {
    console.log('=> TEST PASSED: Pessimistic Locking hoạt động đúng. Chỉ 1 request được phép mua khi số dư vừa đủ.');
  } else {
    console.log('=> TEST FAILED: Race Condition có thể đã xảy ra!');
  }
}

testRaceCondition();
