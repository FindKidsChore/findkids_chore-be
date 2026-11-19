# Backend Coding and Architecture

- File TypeScript dùng convention đang có của NestJS: `*.controller.ts`, `*.service.ts`, `*.module.ts`, `*.dto.ts`, `*.spec.ts`.
- Controller xử lý HTTP/guard/decorator/DTO và ủy quyền nghiệp vụ; không query database trực tiếp trong controller.
- Service giữ nghiệp vụ và phối hợp dependency qua constructor injection. Tách repository/helper khi giúp cô lập persistence hoặc giảm độ phức tạp; không ép mọi module phải có repository.
- Feature module có thể phụ thuộc module khác khi nghiệp vụ thật yêu cầu và public provider được export rõ ràng. Tránh vòng phụ thuộc; không đặt luật cấm cross-import tuyệt đối.
- Dùng `SharedModule` và global infrastructure hiện có, nhưng không chuyển mọi provider dùng hai lần vào shared một cách máy móc.
- DTO hiện chủ yếu dùng `nestjs-zod`/shared schemas. Trước khi sửa, kiểm tra module thật; giữ Swagger tương thích cho Orval Mobile.
- Tránh `any`; comment giải thích invariant, concurrency, retry hoặc workaround, không mô tả code hiển nhiên.
- Không sửa code generated hoặc migration đã áp dụng. Thay đổi database cần migration timestamp mới và nêu tác động forward/rollback.
