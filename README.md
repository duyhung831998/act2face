# Diễn Sâu

Game 2–5 người trên trình duyệt PC: một người làm bảo vệ, những người còn lại giả làm khách NPC để lén phá siêu thị.

## Chạy trên máy
Cần Node 22.18 trở lên.

    npm install
    npm run dev        # mở http://localhost:8787
    npm test           # luật chơi và độ mượt khi mạng chậm

Thêm `?lag=200&jitter=90` vào địa chỉ để thử mạng chậm. Nhấn P trong game để xem số khung hình.

## Đưa lên Cloudflare

    npx wrangler login
    npm run deploy     # in ra địa chỉ https://dien-sau.<tên>.workers.dev

## Cấu trúc
- `src/shared`: luật chơi, di chuyển, bản đồ, NPC. Chạy giống hệt nhau ở máy chủ và chế độ chơi với máy.
- `src/server`: mỗi phòng là một Durable Object, 30 bước/giây, gửi vị trí 15 lần/giây.
- `src/client`: đồ họa, animation (`pose.ts`), làm mượt chuyển động (`motionview.ts`), giao diện.
- `tools`: chụp ảnh kiểm tra và thử nhiều người chơi cùng lúc.
