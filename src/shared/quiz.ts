// What the guard can ask: multiple choice, and only a wrong or missing answer is suspicious.
type Rng = () => number;
/** The question types the guard picks from, keys 1-4. */
export const QUIZ = ['', 'Làm toán', 'Đố mẹo', 'Kiến thức', 'Đi siêu thị'] as const;
export const LETTERS = 'ABCD';
export interface Quiz { q: string; a: string[]; /** 1-4 */ right: number }

/** The right answer comes first; they are shuffled when asked. */
type Row = [string, string, string, string, string];
export const TRICKS: Row[] = [
  ['Con gì càng to càng nhỏ?', 'Con cua', 'Con voi', 'Con kiến', 'Con cá'],
  ['Cái gì càng lau càng ướt?', 'Khăn lau', 'Cái bàn', 'Cửa kính', 'Đôi giày'],
  ['1 kg sắt và 1 kg bông, bên nào nặng hơn?', 'Bằng nhau', 'Sắt', 'Bông', 'Tùy trời mưa'],
  ['Tháng nào có 28 ngày?', 'Tháng nào cũng có', 'Chỉ tháng 2', 'Tháng 2 và 4', 'Không tháng nào'],
  ['Cái gì của bạn nhưng người khác dùng nhiều hơn?', 'Tên của bạn', 'Cái ví', 'Đôi dép', 'Bàn chải'],
  ['Cái gì có cổ mà không có đầu?', 'Cái áo', 'Con gà', 'Con rắn', 'Cái mũ'],
  ['Cái gì đi lên đi xuống mà vẫn đứng yên?', 'Cầu thang', 'Thang máy', 'Con mèo', 'Quả bóng'],
  ['Cái gì có răng mà không cắn?', 'Cái lược', 'Con chó', 'Con chuột', 'Em bé'],
  ['Càng lấy đi càng to ra là cái gì?', 'Cái hố', 'Cái bánh', 'Cục nước đá', 'Cây nến'],
  ['Bố Nam có 3 con: Một, Hai và ai nữa?', 'Nam', 'Ba', 'Bốn', 'Tư'],
  ['Vượt người thứ hai thì bạn đứng thứ mấy?', 'Thứ hai', 'Thứ nhất', 'Thứ ba', 'Bét'],
  ['Gà trống đẻ trứng trên nóc nhà, trứng rơi bên nào?', 'Gà trống không đẻ', 'Bên trái', 'Bên phải', 'Rơi vào tổ'],
  ['Có 3 quả táo, bạn lấy đi 2 quả. Bạn có mấy quả?', '2 quả', '1 quả', '3 quả', '5 quả'],
  ['Cái gì có mặt mà không có mũi?', 'Đồng hồ', 'Con lợn', 'Bác bảo vệ', 'Con voi'],
  ['Cái gì đầy lỗ mà vẫn giữ được nước?', 'Miếng bọt biển', 'Cái rổ', 'Lưới đánh cá', 'Cái rây'],
  ['Trong phòng tối có nến, đèn dầu và bếp. Châm gì trước?', 'Que diêm', 'Cây nến', 'Đèn dầu', 'Cái bếp'],
  ['Xe điện chạy về hướng bắc, khói bay hướng nào?', 'Không có khói', 'Hướng nam', 'Hướng bắc', 'Bay lên trời'],
  ['Có 10 con chim trên cây, bắn rơi 1 con. Trên cây còn mấy?', '0 con', '9 con', '10 con', '1 con'],
];
export const FACTS: Row[] = [
  ['Thủ đô của Việt Nam là thành phố nào?', 'Hà Nội', 'Huế', 'Đà Nẵng', 'Cần Thơ'],
  ['Con nhện có mấy chân?', '8', '6', '10', '4'],
  ['Hành tinh nào gần Mặt Trời nhất?', 'Sao Thủy', 'Sao Kim', 'Sao Hỏa', 'Trái Đất'],
  ['Núi nào cao nhất Việt Nam?', 'Fansipan', 'Bà Đen', 'Ba Vì', 'Langbiang'],
  ['Một đội bóng đá trên sân có mấy người?', '11', '10', '9', '12'],
  ['Nước sôi ở bao nhiêu độ C?', '100', '90', '80', '120'],
  ['Con vật nào chạy nhanh nhất trên cạn?', 'Báo săn', 'Sư tử', 'Ngựa', 'Đà điểu'],
  ['Trộn xanh dương với vàng ra màu gì?', 'Xanh lá', 'Cam', 'Tím', 'Nâu'],
  ['Tháp Eiffel ở thành phố nào?', 'Paris', 'London', 'Rome', 'Berlin'],
  ['Năm nhuận có bao nhiêu ngày?', '366', '365', '364', '360'],
  ['Con nào sau đây là động vật có vú?', 'Cá heo', 'Cá mập', 'Cá chép', 'Chim cánh cụt'],
  ['Sau con giáp Tý là con giáp nào?', 'Sửu', 'Dần', 'Mão', 'Hợi'],
  ['Thành phố nào nổi tiếng với cầu Rồng?', 'Đà Nẵng', 'Hải Phòng', 'Hà Nội', 'Nha Trang'],
  ['Quốc kỳ nước nào có hình lá phong?', 'Canada', 'Nhật Bản', 'Pháp', 'Úc'],
  ['Ai là tác giả Truyện Kiều?', 'Nguyễn Du', 'Nguyễn Trãi', 'Tố Hữu', 'Nam Cao'],
  ['Đại dương nào lớn nhất?', 'Thái Bình Dương', 'Đại Tây Dương', 'Ấn Độ Dương', 'Bắc Băng Dương'],
  ['Kim cương được tạo từ nguyên tố nào?', 'Cacbon', 'Sắt', 'Vàng', 'Bạc'],
  ['Đàn ghi ta thường có mấy dây?', '6', '4', '5', '8'],
];
export const SHOP: Row[] = [
  ['Khu nào trong siêu thị này sàn bị ướt?', 'Hải sản', 'Đồ chơi', 'Điện tử', 'Quần áo'],
  ['Phòng thử đồ nằm ở khu nào?', 'Quần áo', 'Quầy thịt', 'Đồ chơi', 'Hàng khô'],
  ['Nhà bóng nằm ở khu nào?', 'Đồ chơi', 'Hoa quả', 'Hải sản', 'Điện tử'],
  ['Muốn mua tivi thì tới khu nào?', 'Điện tử', 'Hàng khô', 'Hoa quả', 'Quầy thịt'],
  ['Cua đang được bán ở đâu?', 'Hải sản', 'Quầy thịt', 'Ăn thử', 'Hàng khô'],
  ['Gà quay đang được bán ở đâu?', 'Quầy thịt', 'Hải sản', 'Hoa quả', 'Đồ chơi'],
  ['Món nào phải cất trong tủ đông?', 'Kem', 'Gạo', 'Muối', 'Mì gói'],
  ['Món nào sau đây là rau?', 'Cải thảo', 'Táo', 'Xoài', 'Nho'],
  ['Nước mắm được làm từ gì?', 'Cá', 'Tôm', 'Đậu nành', 'Gạo'],
  ['Đậu phụ được làm từ gì?', 'Đậu nành', 'Sữa bò', 'Bột mì', 'Khoai'],
  ['Một tá trứng có mấy quả?', '12', '10', '6', '20'],
  ['Muốn trả tiền thì tới đâu?', 'Quầy thu ngân', 'Phòng loa', 'Phòng thử đồ', 'Cửa kho'],
];
const BANKS = [[], [], TRICKS, FACTS, SHOP];

function sum(r: Rng, shop: boolean): Row {
  const n = (a: number, b: number) => a + Math.floor(r() * (b - a + 1)); let q: string, v: number, near = [1, 2, 10];
  if (shop) {
    const what = ['gói bánh', 'hộp sữa', 'cân cam', 'chai nước'][n(0, 3)], c = n(2, 5), each = n(3, 9), all = c * each;
    if (r() < 0.5) { q = `Mua ${c} ${what}, mỗi thứ ${each} nghìn. Hết bao nhiêu nghìn?`; v = all; near = [each, 2, 5]; }
    else { q = `Mua ${c} ${what}, mỗi thứ ${each} nghìn, đưa 50 nghìn. Thối lại mấy nghìn?`; v = 50 - all; near = [each, 2, 10]; }
  } else {
    const k = n(0, 3), a = n(13, 58), b = n(12, 39), x = n(3, 9), y = n(4, 9), z = n(3, 15);
    if (k === 0) { q = `${a} + ${b} = ?`; v = a + b; } else if (k === 1) { q = `${a + b} − ${b} = ?`; v = a; }
    else if (k === 2) { q = `${x} × ${y + 6} = ?`; v = x * (y + 6); near = [x, 2, 10]; } else { q = `${x} × ${y} + ${z} = ?`; v = x * y + z; near = [x, 1, 10]; }
  }
  const wrong = new Set<number>(); // near misses, on either side, so guessing by size does not work
  for (let i = 0; wrong.size < 3; i++) { const w = v + near[i % 3] * (r() < 0.5 ? -1 : 1) * (i < 9 ? 1 : i); if (w >= 0 && w !== v) wrong.add(w); }
  return [q, ...[v, ...wrong].map(String)] as Row;
}
/** used: the questions already asked in this game. */
export function draw(kind: number, r: Rng, used: Set<string>): Quiz {
  let row: Row;
  if (kind === 1 || (kind === 4 && r() < 0.5)) row = sum(r, kind === 4);
  else {
    let left = BANKS[kind].filter((b) => !used.has(b[0]));
    if (!left.length) { for (const b of BANKS[kind]) used.delete(b[0]); left = BANKS[kind]; }
    row = left[Math.floor(r() * left.length)]; used.add(row[0]);
  }
  const a = row.slice(1); for (let i = 3; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return { q: row[0], a, right: a.indexOf(row[1]) + 1 };
}
