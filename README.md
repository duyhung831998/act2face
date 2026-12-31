# Kẻ Phá Hoại

Game 2–7 người trên trình duyệt PC: một người làm bảo vệ (đủ 7 người thì hai), những người còn lại giả làm khách NPC để lén phá siêu thị.

- Siêu thị 48×34 m, 9 khu, mỗi khu một đặc điểm riêng. 32 khách do máy điều khiển.
- Phe Phá Hoại: 8 trò phá, chuyền gà, hai người khiêng ma-nơ-canh, nhiệm vụ bí mật, phá đủ thì đi bộ ra cửa.
- Bảo vệ: là người duy nhất chạy được, hỏi khách câu trắc nghiệm A, B, C, D, thổi còi, xem camera, nghe chuông báo chỗ bị phá.
- Phòng công khai (hiện trong danh sách) hoặc riêng tư (chỉ vào bằng mã hay link). Bấm Chơi thì bốc thăm bảo vệ, mỗi người làm bảo vệ một vòng.
- 6 sự kiện loa phát thanh. Người bị bắt được chọn sự kiện kế tiếp.
- Trong game: H xem cách chơi, O mở cài đặt.

## Chạy trên máy
Cần Node 22.18 trở lên.

    npm install
    npm run dev        # mở http://localhost:8787
    npm test           # luật chơi và độ mượt khi mạng chậm

Thêm `?lag=200&jitter=90` vào địa chỉ để thử mạng chậm. Nhấn P trong game để xem số khung hình.

## Đưa lên Cloudflare

    npx wrangler login
    npm run deploy     # in ra địa chỉ https://act2face.<tên>.workers.dev

## Cấu trúc
- `src/shared`: luật chơi, di chuyển, bản đồ, NPC. Chạy giống hệt nhau ở máy chủ và chế độ chơi với máy.
- `src/server`: mỗi phòng là một Durable Object, 30 bước/giây, gửi vị trí 15 lần/giây.
- `src/client`: đồ họa, animation (`pose.ts`), làm mượt chuyển động (`motionview.ts`), giao diện.
- `tools`: `stage.mjs` chụp từng cảnh, `sheet.mjs` chụp từng động tác, `online.mjs` thử phòng 7 người.

## Đồ họa

- `node tools/bake.ts`: nặn lại nhân vật (dáng người, tóc) ra `src/client/bodies.ts`. Chỉ cần chạy khi sửa `src/client/builds.ts` hoặc `tools/bake.ts`.
- `npm run build:mau`: góc mẫu khu Hàng khô, đi lại tự do để xem đồ họa và cú ngã.
- `src/client/decor.ts`: trang trí riêng của từng khu; `src/client/goods.ts`: sản phẩm trên kệ.
