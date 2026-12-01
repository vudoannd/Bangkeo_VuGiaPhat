/* ==========================================================================
 * admin/js/b2b-crm-data.js — Bộ dữ liệu & Động cơ tính toán Phễu Khách hàng B2B
 *
 * Bao gồm:
 *   1. 36 Khách hàng B2B mục tiêu (24 KH Tuyến Quận 12 - Hóc Môn & 12 KH Tuyến
 *      Bình Dương - Bình Chánh - Long An), tổng sản lượng 23.850 cuộn/tháng.
 *   2. Động cơ tổng hợp tự động: Khu vực, Nhóm ngành, 7 bước Pipeline,
 *      Thống kê định lượng (Count, Sum, Mean, Median, Min, Max, Std Dev).
 *   3. Động cơ Kiểm toán MOQ (300 - 500 - 1.000 cuộn) & Cảnh báo rủi ro công nợ
 *      cho nhóm Bậc 1 (< 500 cuộn) đang gán chính sách công nợ/đại lý.
 *   4. Lịch đi tuyến gửi mẫu (Sample Run) Thứ 2 -> Thứ 7 & 3 Kịch bản Telesale.
 *   5. Bảng tính Giá vốn, Chiết khấu 3 bậc MOQ & Biên lợi nhuận ròng sau công nợ.
 * ========================================================================== */

(function (Admin) {
  'use strict';

  var STORAGE_KEY_CRM = 'vgp_b2b_crm_v1';
  var STORAGE_KEY_PRICING = 'vgp_b2b_pricing_v1';

  var PIPELINE_STAGES = [
    'Chưa gọi',
    'Không nghe máy / Gọi lại',
    'Đã gọi - Xin gửi mẫu',
    'Đã gửi Sample Kit',
    'Đang báo giá / Thương lượng',
    'Đã chốt đơn',
    'Chưa có nhu cầu'
  ];

  var STAGE_META = {
    'Chưa gọi':                    { step: 1, prob: 0.10, probPct: 10, slaDays: 2, badgeCls: 'bg-secondary',         gateHint: 'Gọi xác minh người phụ trách Thu mua / Quản kho' },
    'Không nghe máy / Gọi lại':    { step: 2, prob: 0.05, probPct: 5,  slaDays: 1, badgeCls: 'bg-warning text-dark', gateHint: 'Đổi khung giờ vàng (8h30-10h30 / 14h-16h) gọi lại sau 24h' },
    'Đã gọi - Xin gửi mẫu':        { step: 3, prob: 0.25, probPct: 25, slaDays: 2, badgeCls: 'bg-info text-dark',    gateHint: 'Bắt buộc có Tên + SĐT người nhận mẫu trước khi xe đi tuyến' },
    'Đã gửi Sample Kit':           { step: 4, prob: 0.50, probPct: 50, slaDays: 2, badgeCls: 'bg-primary',           gateHint: 'Quy tắc 48h vàng: Gọi hỏi kết quả test độ dính OPP / độ dẻo PE' },
    'Đang báo giá / Thương lượng': { step: 5, prob: 0.75, probPct: 75, slaDays: 3, badgeCls: 'bg-primary-emphasis',  gateHint: 'Kiểm toán MOQ & Công nợ, gửi Báo giá PDF 3 bậc qua Zalo' },
    'Đã chốt đơn':                 { step: 6, prob: 1.00, probPct: 100, slaDays: 25, badgeCls: 'bg-success',         gateHint: 'Tạo đơn hàng B2B & hẹn chu kỳ tái đặt hàng (Re-order 25 ngày)' },
    'Chưa có nhu cầu':             { step: 7, prob: 0.00, probPct: 0,  slaDays: 45, badgeCls: 'bg-dark',             gateHint: 'Ghi rõ lý do từ chối & đặt lịch nuôi dưỡng lại sau 30-60 ngày' }
  };

  var LOST_REASONS = [
    'Đang còn hợp đồng / tồn kho NCC cũ (Hẹn gọi lại 30 - 60 ngày)',
    'Giá chào chưa cạnh tranh so với NCC hiện tại',
    'Yêu cầu công nợ dài hạn (45 - 60 ngày) vượt định mức Bậc MOQ',
    'Mẫu thử chưa đạt thông số đặc thù (Độ dính kho lạnh / Độ giãn PE)',
    'Tạm ngưng nhập hàng / Xưởng đang mùa thấp điểm'
  ];

  var SAMPLE_RESULTS = [
    'Chưa gửi',
    'Đang test tại kho',
    'Đạt - Chờ báo giá',
    'Cần chỉnh thông số (MIC/Yard)',
    'Không đạt'
  ];

  var REGIONS = [
    'Quận 12',
    'Hóc Môn',
    'Bình Dương',
    'TP.HCM (KCN)',
    'Long An'
  ];

  var INDUSTRIES = [
    'Logistics & Kho vận',
    'Thực phẩm & FMCG',
    'Thùng Carton & Bao bì',
    'Gỗ & Nội thất',
    'Nông sản & Phân bón'
  ];

  var SALES_REPS = [
    {
      id: 'KAM_VIET',
      name: 'Lê Quốc Việt (KAM Đầu tàu 1.000c)',
      shortName: 'Lê Quốc Việt (KAM)',
      routeFocus: 'Chuyên trách Key Accounts >= 1.000 cuộn/tháng (Toàn tuyến)',
      phone: '0909 818 222',
      badgeCls: 'bg-warning-subtle text-warning-emphasis border border-warning-subtle',
      targetVolume: 5000
    },
    {
      id: 'SALE_TUAN',
      name: 'Nguyễn Minh Tuấn (Tuyến 1: Q12 - Hóc Môn)',
      shortName: 'Minh Tuấn (Q12-HM)',
      routeFocus: 'Tuyến 1: Quận 12 & Hóc Môn (Chạy mẫu T2-T4, Ghép tải T5)',
      phone: '0903 515 668',
      badgeCls: 'bg-primary-subtle text-primary-emphasis border border-primary-subtle',
      targetVolume: 11500
    },
    {
      id: 'SALE_NAM',
      name: 'Trần Hoàng Nam (Tuyến 2: BD - BC - Long An)',
      shortName: 'Hoàng Nam (KCN Tỉnh)',
      routeFocus: 'Tuyến 2: KCN Sóng Thần BD (T3), Vĩnh Lộc BC (T5) & Long An (T7)',
      phone: '0918 727 999',
      badgeCls: 'bg-success-subtle text-success-emphasis border border-success-subtle',
      targetVolume: 7350
    }
  ];

  var DEFAULT_CRM_RECORDS = [
    // ================= TUYẾN 1: QUẬN 12 & HÓC MÔN (24 KH) =================
    {
      code: 'KH01', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'Thới An',
      industry: 'Logistics & Kho vận', company: 'Công ty TNHH Kho Vận Sài Gòn (Saigon Logistics)',
      address: '102 Đ. Lê Thị Riêng, Thới An, Quận 12, TP.HCM', phone: '028 3636 5857',
      website: 'saigonlogistics.com.vn', contactPerson: '', mainProduct: 'Màng PE Pallet + Băng keo OPP',
      expectedVolume: 800, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ 30 ngày + Giao tận kho', nextFollowUp: '',
      notes: 'Kho Fulfillment đóng hàng nghìn đơn/ngày & quấn pallet xuất nhập liên tục; nhạy cảm độ dính & độ dẻo PE.'
    },
    {
      code: 'KH02', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'An Phú Đông',
      industry: 'Logistics & Kho vận', company: 'Quý Long Logistics - Tổng Kho Miền Nam',
      address: '471A QL1A, An Phú Đông, Quận 12, TP.HCM', phone: '0979 256 789',
      website: 'vantaibacnam.vn', contactPerson: '', mainProduct: 'Màng PE quấn kiện lớn',
      expectedVolume: 600, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Giao ghép chuyến QL1A', nextFollowUp: '',
      notes: 'Tổng kho vận tải Bắc Nam, cần PE dai quấn cố định kiện hàng lớn tránh xê dịch khi bốc xếp.'
    },
    {
      code: 'KH03', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'Thới An',
      industry: 'Logistics & Kho vận', company: 'Kho NETPOST Quận 12 (Logistics & Express)',
      address: '271 Tô Ngọc Vân, Thới An, Quận 12, TP.HCM', phone: '1900 3351',
      website: 'netpost.vn', contactPerson: '', mainProduct: 'Băng keo OPP + Màng PE',
      expectedVolume: 500, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ gối đầu', nextFollowUp: '',
      notes: 'Kho chuyển phát nhanh, tiêu thụ lượng lớn băng keo niêm phong thùng và PE bọc kiện.'
    },
    {
      code: 'KH04', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'Tân Chánh Hiệp',
      industry: 'Logistics & Kho vận', company: 'HTL Logistics Solutions',
      address: 'Anna Building, Quận 12, TP.HCM', phone: '028 3866 5665',
      website: 'htlvietnam.com.vn', contactPerson: '', mainProduct: 'Màng PE quấn pallet',
      expectedVolume: 400, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ linh hoạt', nextFollowUp: '',
      notes: 'Liên hệ phòng Mua hàng xin thông tin kho khai thác để gửi Sample Kit trực tiếp.'
    },
    {
      code: 'KH05', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'Thới An',
      industry: 'Logistics & Kho vận', company: 'Nhất Tín Logistics - Bưu cục/Kho Quận 12',
      address: '421 Đ. Lê Thị Riêng, Thới An, Quận 12, TP.HCM', phone: '1900 636688',
      website: 'ntlogistics.vn', contactPerson: '', mainProduct: 'Màng PE + Băng keo OPP',
      expectedVolume: 700, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Hợp đồng nguyên tắc', nextFollowUp: '',
      notes: 'Nằm cùng trục Lê Thị Riêng với Saigon Logistics, tiện ghép chuyến gửi mẫu thử cùng buổi.'
    },
    {
      code: 'KH06', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'An Phú Đông',
      industry: 'Thực phẩm & FMCG', company: 'Công ty CP Thực Phẩm Vĩnh Thành Đạt (Vfood)',
      address: '350/25 Đường T15, An Phú Đông, Quận 12, TP.HCM', phone: '028 3719 9555',
      website: 'vinhthanhdat.com.vn', contactPerson: '', mainProduct: 'Băng keo OPP chịu ẩm + PE',
      expectedVolume: 1000, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ 30 ngày + Lịch giao cố định', nextFollowUp: '',
      notes: 'Xưởng chế biến & đóng gói thực phẩm quy mô lớn đi siêu thị hàng ngày; cần băng keo bám dính tốt môi trường lạnh/ẩm.'
    },
    {
      code: 'KH07', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'An Phú Đông',
      industry: 'Thực phẩm & FMCG', company: 'Công ty TNHH SX TM DV Thực Phẩm Toàn Thắng',
      address: '806 5TL47, KP2, An Phú Đông, Quận 12, TP.HCM', phone: '0982 468 139',
      website: 'toanthangfood.com.vn', contactPerson: '', mainProduct: 'Băng keo OPP đủ yard + PE',
      expectedVolume: 400, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ gối đầu', nextFollowUp: '',
      notes: 'Xưởng thực phẩm đóng thùng carton xuất kho đều đặn, nhấn mạnh cam kết đủ yard và lõi mỏng.'
    },
    {
      code: 'KH08', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'Thới An',
      industry: 'Thực phẩm & FMCG', company: 'Công ty TNHH SX TM Thực Phẩm Quang Khấp (QKFOODS)',
      address: '490 Lê Văn Khương, Thới An, Quận 12, TP.HCM', phone: '0962 278 145',
      website: '', contactPerson: '', mainProduct: 'Băng keo OPP + Màng PE',
      expectedVolume: 350, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Bao test 1 ngày tại xưởng', nextFollowUp: '',
      notes: 'Tuyến Lê Văn Khương (Thới An), thuận tiện ghé trực tiếp gửi hộp mẫu cho Quản đốc xưởng.'
    },
    {
      code: 'KH09', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'Thới An',
      industry: 'Thực phẩm & FMCG', company: 'Công ty TNHH Thực Phẩm Xanh Loving',
      address: '147 Đường Thới An 16, Thới An, Quận 12, TP.HCM', phone: '0902 142 222',
      website: 'lovingveganfood.vn', contactPerson: '', mainProduct: 'Băng keo OPP đóng thùng + PE',
      expectedVolume: 500, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ linh hoạt', nextFollowUp: '',
      notes: 'Sản xuất thực phẩm chay đóng thùng đi phân phối toàn quốc; tiêu thụ đều đặn hàng tháng.'
    },
    {
      code: 'KH10', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'Hiệp Thành',
      industry: 'Thực phẩm & FMCG', company: 'Công ty TNHH Yakult Việt Nam - Trung Tâm Quận 12',
      address: '4/2C Đ. Bùi Văn Ngữ, Quận 12, TP.HCM', phone: '028 6281 4235',
      website: 'yakult.vn', contactPerson: '', mainProduct: 'Màng PE quấn khay/thùng',
      expectedVolume: 450, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Báo giá sỉ B2B', nextFollowUp: '',
      notes: 'Trung tâm phân phối đồ uống lên men bảo quản lạnh, cần màng PE dẻo không rách ở nhiệt độ mát.'
    },
    {
      code: 'KH11', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'An Phú Đông',
      industry: 'Thùng Carton & Bao bì', company: 'Công ty CP XNK Bao Bì Boxes Việt Nam',
      address: '117/5 Võ Thị Thừa, An Phú Đông, Quận 12, TP.HCM', phone: '0869 222 247',
      website: 'boxes.com.vn', contactPerson: '', mainProduct: 'Đại lý sỉ OPP & Màng PE',
      expectedVolume: 1000, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Chiết khấu đại lý + Công nợ', nextFollowUp: '',
      notes: 'Xưởng sản xuất thùng carton lớn cho E-commerce; chào làm nhà cung cấp chiến lược để họ bán kèm thùng carton.'
    },
    {
      code: 'KH12', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'Tân Thới Hiệp',
      industry: 'Thùng Carton & Bao bì', company: 'Bao Bì Tiến Thành - Xưởng Hộp Giấy, Túi Giấy',
      address: '15/11 Nguyễn Thị Căn, Tân Thới Hiệp, Quận 12, TP.HCM', phone: '0965 336 456',
      website: '', contactPerson: '', mainProduct: 'Băng keo OPP + PE bọc pallet giấy',
      expectedVolume: 400, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Giá sỉ đại lý bao bì', nextFollowUp: '',
      notes: 'Vừa dùng PE quấn kiện hộp giấy thành phẩm chống ẩm, vừa có thể nhập sỉ bán chéo cho khách.'
    },
    {
      code: 'KH13', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'Thới An',
      industry: 'Thùng Carton & Bao bì', company: 'Bao Bì Hùng Anh Quận 12',
      address: '29/1 Thới An, Quận 12, TP.HCM', phone: '0972 377 333',
      website: '', contactPerson: '', mainProduct: 'Đại lý Băng keo OPP & PE',
      expectedVolume: 600, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ gối đầu đại lý', nextFollowUp: '',
      notes: 'Đánh vào cam kết hàng chuẩn thông số để đại lý giữ uy tín với khách xưởng của họ.'
    },
    {
      code: 'KH14', routeGroup: 'Q12_HM', region: 'Quận 12', ward: 'Tân Thới Nhất',
      industry: 'Thùng Carton & Bao bì', company: 'Công ty TNHH Bao Bì Đức Ân',
      address: '22 Đường Tân Thới Nhất 7, Quận 12, TP.HCM', phone: '0903 137 696',
      website: 'ducanlabel.vn', contactPerson: '', mainProduct: 'Băng keo OPP + Màng PE',
      expectedVolume: 350, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Giao nhanh + Công nợ', nextFollowUp: '',
      notes: 'Xưởng in ấn tem nhãn & bao bì, cần băng keo dán thùng thành phẩm và PE bọc kiện giao khách.'
    },
    {
      code: 'KH15', routeGroup: 'Q12_HM', region: 'Hóc Môn', ward: 'Bà Điểm',
      industry: 'Gỗ & Nội thất', company: 'Công ty TNHH SX KD Nội Thất Tân Á Châu',
      address: '59/9 Ấp Tiền Lân, Bà Điểm, Hóc Môn, TP.HCM', phone: '0919 446 263',
      website: 'sofatanachau.com', contactPerson: '', mainProduct: 'Màng PE khổ rộng quấn Sofa',
      expectedVolume: 800, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ 30 ngày + Bao đổi trả', nextFollowUp: '',
      notes: 'Xưởng sản xuất sofa lớn; bắt buộc quấn nhiều lớp màng PE độ co giãn cao không đứt ở góc cạnh.'
    },
    {
      code: 'KH16', routeGroup: 'Q12_HM', region: 'Hóc Môn', ward: 'Bà Điểm',
      industry: 'Gỗ & Nội thất', company: 'Công ty SX Nội Thất Gỗ Tự Nhiên Huỳnh Gia Mộc',
      address: '29/11W Đông Lân - Hưng Lân, Bà Điểm, Hóc Môn, TP.HCM', phone: '0916 866 782',
      website: 'huynhgiamoc.vn', contactPerson: '', mainProduct: 'Màng PE quấn nội thất gỗ + OPP',
      expectedVolume: 600, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Giao theo lịch xuất xưởng', nextFollowUp: '',
      notes: 'Nội thất gỗ tự nhiên cao cấp cần quấn PE kỹ chống trầy xước và bụi bẩn khi vận chuyển lắp đặt.'
    },
    {
      code: 'KH17', routeGroup: 'Q12_HM', region: 'Hóc Môn', ward: 'Tân Hiệp',
      industry: 'Gỗ & Nội thất', company: 'Công ty CP XD - Trang Trí Nội Thất Ngô Gia',
      address: '141/6C Đ. Song Hành QL22, Hóc Môn, TP.HCM', phone: '028 6251 2846',
      website: '', contactPerson: '', mainProduct: 'Màng PE quấn tay + Băng keo',
      expectedVolume: 450, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ linh hoạt', nextFollowUp: '',
      notes: 'Nằm ngay trục Song Hành QL22, rất thuận tiện cho xe tải ghép chuyến giao hàng.'
    },
    {
      code: 'KH18', routeGroup: 'Q12_HM', region: 'Hóc Môn', ward: 'Xuân Thới Thượng',
      industry: 'Gỗ & Nội thất', company: 'Xưởng Gia Công Gỗ Nội Thất Biển Đông Nam Á',
      address: '187/11 ĐH65B, Ấp 10, Hóc Môn, TP.HCM', phone: 'Liên hệ trực tiếp',
      website: '', contactPerson: '', mainProduct: 'Màng PE bọc ván/đồ gỗ',
      expectedVolume: 400, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Gửi mẫu trực tiếp tại xưởng', nextFollowUp: '',
      notes: 'Kết hợp ghé trực tiếp khi đi phát mẫu khu vực Bà Điểm - Xuân Thới Thượng.'
    },
    {
      code: 'KH19', routeGroup: 'Q12_HM', region: 'Hóc Môn', ward: 'Tân Thới Nhì',
      industry: 'Logistics & Kho vận', company: 'Logistik Unicorp Vietnam',
      address: '3/40E Dương Công Khi, Ấp Tân Thới Nhì 10, Hóc Môn, TP.HCM', phone: '0928 177 288',
      website: 'logistikvietnam.com', contactPerson: '', mainProduct: 'Màng PE quấn pallet + OPP',
      expectedVolume: 750, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ 30 ngày', nextFollowUp: '',
      notes: 'Đơn vị kho vận chuyên nghiệp trên trục Dương Công Khi, sản lượng PE quấn pallet ổn định.'
    },
    {
      code: 'KH20', routeGroup: 'Q12_HM', region: 'Hóc Môn', ward: 'Tân Xuân',
      industry: 'Logistics & Kho vận', company: 'Công ty TNHH Minh Phú Logistics',
      address: '8 Phạm Thị Vàng, Ấp Mới 1, Hóc Môn, TP.HCM', phone: 'Liên hệ web',
      website: 'minhphulogistics.com', contactPerson: '', mainProduct: 'Màng PE + Băng keo OPP',
      expectedVolume: 500, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Ghép chuyến xe tải', nextFollowUp: '',
      notes: 'Kho bãi vận tải hàng hóa, cần nguồn cung PE chuẩn lõi để tối ưu chi phí đóng kiện.'
    },
    {
      code: 'KH21', routeGroup: 'Q12_HM', region: 'Hóc Môn', ward: 'Xuân Thới Thượng',
      industry: 'Thùng Carton & Bao bì', company: 'Công ty TNHH SX Bao Bì Tân Thuận Thiên',
      address: '19/2M Đường Huỳnh Thị Mài, Hóc Môn, TP.HCM', phone: '028 6257 0646',
      website: 'tanthuanthienco.com', contactPerson: '', mainProduct: 'Đại lý sỉ Băng keo & PE',
      expectedVolume: 600, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Chiết khấu đại lý + Công nợ', nextFollowUp: '',
      notes: 'Xưởng sản xuất bao bì lâu năm tại Hóc Môn, tiềm năng lấy sỉ định kỳ số lượng lớn.'
    },
    {
      code: 'KH22', routeGroup: 'Q12_HM', region: 'Hóc Môn', ward: 'Tân Hiệp',
      industry: 'Thùng Carton & Bao bì', company: 'Công ty TNHH Bao Bì Việt',
      address: 'Tân Hiệp Vĩnh Lộc, Hóc Môn, TP.HCM', phone: '0939 432 068',
      website: 'baobiviet.vn', contactPerson: '', mainProduct: 'Băng keo OPP + Màng PE',
      expectedVolume: 550, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ gối đầu', nextFollowUp: '',
      notes: 'Chào giải pháp cung ứng bổ trợ băng keo đủ yard cho tệp khách hàng bao bì sẵn có của họ.'
    },
    {
      code: 'KH23', routeGroup: 'Q12_HM', region: 'Hóc Môn', ward: 'Xuân Thới Sơn',
      industry: 'Thùng Carton & Bao bì', company: 'Công ty TNHH SX Nhựa Vĩnh Phát P.P',
      address: '36D Dương Công Khi, Ấp 4, Xuân Thới Sơn, Hóc Môn, TP.HCM', phone: '0908 557 011',
      website: '', contactPerson: '', mainProduct: 'Băng keo OPP dán thùng + PE',
      expectedVolume: 450, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Giao ghép tuyến Dương Công Khi', nextFollowUp: '',
      notes: 'Cùng trục đường Dương Công Khi với Logistik Unicorp, gộp chung lịch đi gửi Sample Kit.'
    },
    {
      code: 'KH24', routeGroup: 'Q12_HM', region: 'Hóc Môn', ward: 'Thị trấn Hóc Môn',
      industry: 'Thùng Carton & Bao bì', company: 'Công ty CP Bao Bì Nhựa Mạnh Tiến Phát',
      address: '139 Đ. Lê Lợi, Hóc Môn, TP.HCM', phone: '0909 545 950',
      website: '', contactPerson: '', mainProduct: 'Đại lý phân phối OPP & PE',
      expectedVolume: 700, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Giá sỉ theo MOQ 500-1000 cuộn', nextFollowUp: '',
      notes: 'Cửa hàng/công ty phân phối bao bì nhựa lớn trên đường Lê Lợi, tiềm năng nhập sỉ đều hàng tháng.'
    },

    // ================= TUYẾN 2: BÌNH DƯƠNG - BÌNH CHÁNH - LONG AN (12 KH) =================
    {
      code: 'BD01', routeGroup: 'BD_BC_LA', region: 'Bình Dương', ward: 'KCN Sóng Thần 2 (Dĩ An)',
      industry: 'Logistics & Kho vận', company: 'Tổng kho Sóng Thần - Công ty CP Kho Vận Bình Minh',
      address: 'Đường ĐT 743, KCN Sóng Thần 2, Dĩ An, Bình Dương', phone: 'Liên hệ BQL/Thu mua',
      website: '', contactPerson: '', mainProduct: 'Màng PE quấn pallet chuẩn lõi',
      expectedVolume: 1000, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Ghép chuyến Thứ 3 + Công nợ', nextFollowUp: '',
      notes: 'Tổng kho trung chuyển lớn, tần suất quấn pallet lên xuống container liên tục.'
    },
    {
      code: 'BD02', routeGroup: 'BD_BC_LA', region: 'Bình Dương', ward: 'Thuận An / Dĩ An',
      industry: 'Logistics & Kho vận', company: 'Kho trung chuyển Eimskip DC1',
      address: 'KP Bình Thuận 2, Thuận An / Dĩ An, Bình Dương', phone: 'Liên hệ phòng Mua hàng',
      website: 'eimskip.vn', contactPerson: '', mainProduct: 'Màng PE + Băng keo OPP',
      expectedVolume: 800, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ 30 ngày', nextFollowUp: '',
      notes: 'Chuyên fulfillment & phân phối quốc tế, yêu cầu khắt khe về độ dày MIC và chiều dài thực.'
    },
    {
      code: 'BD03', routeGroup: 'BD_BC_LA', region: 'Bình Dương', ward: 'KCN Sóng Thần (Dĩ An)',
      industry: 'Logistics & Kho vận', company: 'Tổng kho Gemadept Logistics Sóng Thần',
      address: 'KCN Sóng Thần, Dĩ An, Bình Dương', phone: 'Liên hệ bộ phận Vật tư',
      website: 'gemadeptlogistics.com.vn', contactPerson: '', mainProduct: 'Màng PE quấn máy & quấn tay',
      expectedVolume: 1000, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Hợp đồng cung ứng định kỳ', nextFollowUp: '',
      notes: 'Tiêu thụ sản lượng lớn, ưu tiên gửi Hồ sơ năng lực + Sample Kit cho trưởng kho.'
    },
    {
      code: 'BD04', routeGroup: 'BD_BC_LA', region: 'Bình Dương', ward: 'KCN Sóng Thần (Dĩ An)',
      industry: 'Thực phẩm & FMCG', company: 'Hệ thống NPP Vệ tinh PepsiCo / Uni-President',
      address: 'Quanh KCN Sóng Thần, Dĩ An, Bình Dương', phone: 'Khảo sát trực tiếp',
      website: '', contactPerson: '', mainProduct: 'Màng PE quấn pallet nước/thực phẩm',
      expectedVolume: 900, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ gối đầu linh hoạt', nextFollowUp: '',
      notes: 'Các NPP cấp 1 ngành FMCG xuất hàng mỗi ngày, rất cần PE dẻo và công nợ linh hoạt.'
    },
    {
      code: 'BC01', routeGroup: 'BD_BC_LA', region: 'TP.HCM (KCN)', ward: 'KCN Vĩnh Lộc (Bình Chánh)',
      industry: 'Thực phẩm & FMCG', company: 'Công ty CP Thực Phẩm Cholimex',
      address: 'Lô C40-43/1 Đường 7, KCN Vĩnh Lộc, Bình Chánh, TP.HCM', phone: 'Liên hệ P. Thu mua',
      website: 'cholimexfood.com.vn', contactPerson: '', mainProduct: 'Băng keo OPP dán thùng + PE',
      expectedVolume: 1000, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Ghép chuyến Thứ 5 + Công nợ', nextFollowUp: '',
      notes: 'Đóng gói tương ớt, nước chấm số lượng khổng lồ bằng thùng carton và quấn pallet xuất khẩu.'
    },
    {
      code: 'BC02', routeGroup: 'BD_BC_LA', region: 'TP.HCM (KCN)', ward: 'KCN Vĩnh Lộc (Bình Chánh)',
      industry: 'Thực phẩm & FMCG', company: 'Công ty Thủy Hải Sản Việt Nhật',
      address: 'Lô C34/I Đường 2G, KCN Vĩnh Lộc, Bình Chánh, TP.HCM', phone: 'Liên hệ P. Vật tư',
      website: '', contactPerson: '', mainProduct: 'Băng keo OPP chịu lạnh + PE',
      expectedVolume: 700, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Bao test độ dính kho lạnh', nextFollowUp: '',
      notes: 'Ngành thủy sản đông lạnh cần băng keo độ bám dính cao không bong tróc trong môi trường ẩm/lạnh.'
    },
    {
      code: 'BC03', routeGroup: 'BD_BC_LA', region: 'TP.HCM (KCN)', ward: 'KCN Vĩnh Lộc (Bình Chánh)',
      industry: 'Thực phẩm & FMCG', company: 'Công ty SX TM Tân Quang Minh (Nước giải khát Bidrico)',
      address: 'Lô C21-23/I Đường 2F, KCN Vĩnh Lộc, Bình Chánh, TP.HCM', phone: 'Liên hệ P. Cung ứng',
      website: 'bidrico.com.vn', contactPerson: '', mainProduct: 'Màng PE quấn pallet + OPP',
      expectedVolume: 900, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Công nợ 30 ngày', nextFollowUp: '',
      notes: 'Hàng nước giải khát nặng, cần màng PE độ căng kéo tốt để giữ vững kiện hàng trên pallet.'
    },
    {
      code: 'BC04', routeGroup: 'BD_BC_LA', region: 'TP.HCM (KCN)', ward: 'KCN Vĩnh Lộc (Bình Chánh)',
      industry: 'Thùng Carton & Bao bì', company: 'Công ty Bao Bì Sài Gòn & Bao Bì Visingpack',
      address: 'Lô B56-57 Đường 2E & Lô C10/I Đường 2F, KCN Vĩnh Lộc', phone: 'Liên hệ P. Kinh doanh/Mua hàng',
      website: '', contactPerson: '', mainProduct: 'Đại lý cấp 1 OPP & Màng PE',
      expectedVolume: 800, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Giá sỉ nhà máy + Công nợ', nextFollowUp: '',
      notes: 'Hợp tác cung ứng chéo băng keo & PE cho tệp khách hàng mua thùng carton của họ.'
    },
    {
      code: 'LA01', routeGroup: 'BD_BC_LA', region: 'Long An', ward: 'KCN Thủ Thừa (Thủ Thừa)',
      industry: 'Nông sản & Phân bón', company: 'Công ty TNHH Lương Thực Dương Gia Bảo',
      address: 'KCN Thủ Thừa, Thị trấn Thủ Thừa, Long An', phone: 'Liên hệ Quản đốc kho',
      website: '', contactPerson: '', mainProduct: 'Màng PE quấn kiện bao tải',
      expectedVolume: 600, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Ghép chuyến Thứ 7 + Công nợ', nextFollowUp: '',
      notes: 'Ngành lương thực đóng bao trên pallet, cần màng PE chống bụi ẩm và cố định bao.'
    },
    {
      code: 'LA02', routeGroup: 'BD_BC_LA', region: 'Long An', ward: 'KCN Thủ Thừa (Thủ Thừa)',
      industry: 'Nông sản & Phân bón', company: 'Công ty TNHH Xuất Nhập Khẩu Nina Agro',
      address: 'KCN Thủ Thừa, Thị trấn Thủ Thừa, Long An', phone: 'Liên hệ P. Thu mua',
      website: '', contactPerson: '', mainProduct: 'Màng PE + Băng keo xuất khẩu',
      expectedVolume: 650, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Cam kết chuẩn thông số', nextFollowUp: '',
      notes: 'Nông sản xuất khẩu đòi hỏi đóng gói chắc chắn, đủ tiêu chuẩn lưu kho và vận chuyển container.'
    },
    {
      code: 'LA03', routeGroup: 'BD_BC_LA', region: 'Long An', ward: 'KCN Thủ Thừa (Thủ Thừa)',
      industry: 'Nông sản & Phân bón', company: 'Công ty Cổ phần Phân Bón Nutri One',
      address: 'KCN Thủ Thừa, Thị trấn Thủ Thừa, Long An', phone: 'Liên hệ P. Vật tư',
      website: '', contactPerson: '', mainProduct: 'Màng PE dày quấn bao phân bón',
      expectedVolume: 800, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Ghép chuyến Thứ 7 ưu đãi cước', nextFollowUp: '',
      notes: 'Bao phân bón nặng và dễ rách, cần màng PE dày (17-20 mic) quấn chặt tránh đổ vỡ khi nâng hạ.'
    },
    {
      code: 'LA04', routeGroup: 'BD_BC_LA', region: 'Long An', ward: 'KCN Vĩnh Lộc 2 (Bến Lức)',
      industry: 'Logistics & Kho vận', company: 'Kho lạnh Eimskip Long An',
      address: 'Lô E2-E3 Đường VL7, KCN Vĩnh Lộc 2, Bến Lức, Long An', phone: 'Liên hệ Quản lý kho',
      website: 'eimskip.vn', contactPerson: '', mainProduct: 'Màng PE & Băng keo chịu nhiệt thấp',
      expectedVolume: 850, status: 'Chưa gọi', lastCallDate: '', sampleSentDate: '',
      sampleResult: 'Chưa gửi', policy: 'Đồng bộ cùng Eimskip DC1 Dĩ An', nextFollowUp: '',
      notes: 'Nhu cầu vật tư đóng gói chịu nhiệt độ kho lạnh cực lớn; nằm ngay giáp ranh Bến Lức - Thủ Thừa.'
    }
  ];

  var WEEKLY_SCHEDULE = [
    {
      day: 'Thứ 2',
      route: 'Quận 12 (Đợt 1)',
      cluster: 'Thới An - An Phú Đông - Tân Thới Hiệp',
      morning: 'Gọi Telesale toàn bộ 14 KH Quận 12 để xin tên người nhận mẫu & xác nhận địa chỉ kho.',
      afternoon: 'Chạy xe máy đi rải 8-10 Hộp Sample Kit dọc trục Lê Thị Riêng, Lê Văn Khương, QL1A.',
      badge: 'primary'
    },
    {
      day: 'Thứ 3',
      route: 'Bình Dương (Dĩ An)',
      cluster: 'KCN Sóng Thần 1 & 2 - Thuận An',
      morning: 'Ghép chuyến xe tải giao đơn sỉ (300-1000 cuộn) cho khách Bình Dương.',
      afternoon: 'Ghé phát Sample Kit trực tiếp cho các Tổng kho Logistics & NPP FMCG tại Sóng Thần.',
      badge: 'success'
    },
    {
      day: 'Thứ 4',
      route: 'Hóc Môn',
      cluster: 'Bà Điểm - Xuân Thới Sơn - Tân Hiệp',
      morning: 'Gọi Telesale 10 KH Hóc Môn (Xưởng Sofa/Gỗ & Bao bì) hẹn gửi mẫu.',
      afternoon: 'Chạy tuyến Bà Điểm - Dương Công Khi - QL22 phát Sample Kit màng PE khổ rộng cho các xưởng gỗ.',
      badge: 'warning'
    },
    {
      day: 'Thứ 5',
      route: 'Bình Chánh & Quận 12',
      cluster: 'KCN Vĩnh Lộc - Tân Thới Nhất',
      morning: 'Ghép chuyến xe tải giao đơn tuyến Quận 12 - Hóc Môn - Bình Chánh.',
      afternoon: 'Gọi Follow-up (Cuộc gọi 2) cho các KH Quận 12 đã nhận mẫu từ Thứ 2 để lấy kết quả test & báo giá.',
      badge: 'info'
    },
    {
      day: 'Thứ 6',
      route: 'Hóc Môn & Bình Dương',
      cluster: 'Toàn tuyến đã gửi mẫu trong tuần',
      morning: 'Gọi Follow-up (Cuộc gọi 2) cho KH Hóc Môn & Dĩ An; gửi bảng giá công nợ qua Zalo/Email.',
      afternoon: 'Chốt danh sách đơn hàng lớn cần xếp xe tải cho Thứ 7 và đầu tuần sau.',
      badge: 'secondary'
    },
    {
      day: 'Thứ 7',
      route: 'Long An',
      cluster: 'KCN Vĩnh Lộc 2 (Bến Lức) - KCN Thủ Thừa',
      morning: 'Chạy tuyến xe tải giao hàng & kết hợp gửi Sample Kit cho cụm Bến Lức - Thủ Thừa.',
      afternoon: 'Tổng kết CRM tuần: Cập nhật trạng thái phễu, lọc danh sách KH cần gọi lại vào Thứ 2.',
      badge: 'danger'
    }
  ];

  var SAMPLE_KIT_SPECS = '1 cuộn Màng PE chuẩn lõi mỏng + 2 cuộn Băng keo OPP (1 trong, 1 đục đủ yard) + Bảng thông số kỹ thuật (ghi rõ độ dày MIC, trọng lượng lõi gram, chiều dài thực) + Card Visit / QR Zalo nhận báo giá sỉ.';

  var TELESALE_SCRIPTS = [
    {
      id: 'call1',
      title: 'Kịch bản Cuộc gọi 1 (Xin gửi mẫu Sample Kit)',
      template: '“Chào anh/chị {contact}, em gọi từ xưởng Băng keo & Màng PE Vũ Gia Phát. Kho {company} mình đóng hàng và quấn pallet liên tục, không biết dạo này các bạn kho có gặp tình trạng mua phải PE lõi giấy quá dày hay băng keo thiếu yard làm đội chi phí không ạ? Bên em cam kết chuẩn thông số, lõi mỏng, bao kéo căng không đứt. Chiều nay xe bên em đi ngang {location}, em gửi tặng kho mình 1 hộp mẫu miễn phí để anh em quấn thử nhé?”'
    },
    {
      id: 'call2',
      title: 'Kịch bản Cuộc gọi 2 (Follow-up sau 2 ngày nhận mẫu)',
      template: '“Chào anh/chị {contact}, hôm trước bên em có gửi bộ mẫu PE và băng keo OPP qua kho {company} mình, các bạn đóng gói test thử độ dai và độ dính thấy ổn chứ ạ? Với định mức lấy từ 300 - 1.000 cuộn, bên em hỗ trợ công nợ gối đầu linh hoạt và miễn phí ghép chuyến xe tải giao tận kho tại {location} (báo trước 1-2 ngày). Em gửi bảng giá sỉ tốt nhất qua Zalo để anh/chị đối chiếu chi phí cho đợt nhập tháng này nhé?”'
    },
    {
      id: 'agency',
      title: 'Kịch bản Chào Đại lý Bao bì / Xưởng Carton',
      template: '“Chào anh/chị {contact}, em thấy bên {company} mình chuyên cung cấp thùng carton và bao bì ở {location}. Khách mua thùng carton thường hỏi mua kèm băng keo OPP và màng PE. Bên em chuyên bỏ sỉ nguồn hàng đủ yard, chuẩn lõi với giá gốc tận xưởng và hỗ trợ công nợ để bên mình phân phối kèm tăng doanh thu mà không lo chôn vốn. Em gửi mẫu và bảng chiết khấu đại lý qua anh/chị xem thử nhé?”'
    }
  ];

  var DEFAULT_PRICING_CONFIG = {
    workingCapitalRateMonthly: 1.2, // %/tháng
    truckFeePerRoll: 500,           // VNĐ/cuộn
    tier2DiscountPct: 4.0,          // % CK Bậc 2 (500-799 cuộn)
    tier2CreditDays: 15,            // Số ngày công nợ Bậc 2
    tier3DiscountPct: 8.0,          // % CK Bậc 3 (800-1000+ cuộn)
    tier3CreditDays: 30,            // Số ngày công nợ Bậc 3
    multiProductTierMode: 'COMBINED_VOL', // COMBINED_VOL | MOV_GUARD | PER_SKU
    tier2MinOrderValue: 15000000,   // Ngưỡng giá trị đơn tối thiểu mở Bậc 2 (Phương án 2)
    tier3MinOrderValue: 30000000,   // Ngưỡng giá trị đơn tối thiểu mở Bậc 3 (Phương án 2)
    products: [
      {
        code: 'PE-01',
        name: 'Màng PE Quấn Tay 50cm (17 mic - 20 mic, chuẩn lõi giấy mỏng)',
        targetIndustries: 'Logistics, Kho vận, Thực phẩm, FMCG',
        factoryCost: 92000,
        tier1BasePrice: 115000
      },
      {
        code: 'PE-02',
        name: 'Màng PE Khổ Rộng Quấn Sofa & Nội Thất Gỗ (độ giãn cao)',
        targetIndustries: 'Gỗ & Nội thất (Bà Điểm, Hóc Môn)',
        factoryCost: 135000,
        tier1BasePrice: 168000
      },
      {
        code: 'PE-03',
        name: 'Màng PE Quấn Pallet Chịu Lạnh / Bao Tải Nặng',
        targetIndustries: 'Kho lạnh, Thủy sản, Nông sản & Phân bón',
        factoryCost: 108000,
        tier1BasePrice: 135000
      },
      {
        code: 'OPP-01',
        name: 'Băng Keo OPP Trong / Đục 48mm x 100 Yard (cam kết đủ yard)',
        targetIndustries: 'Thực phẩm, E-commerce, Thùng Carton',
        factoryCost: 8800,
        tier1BasePrice: 11500
      },
      {
        code: 'OPP-02',
        name: 'Băng Keo OPP Trong / Đục 48mm x 200 Yard (cuộn lớn tiết kiệm lõi)',
        targetIndustries: 'Xưởng sản xuất, Đại lý bao bì B2B',
        factoryCost: 16800,
        tier1BasePrice: 21500
      }
    ]
  };

  /* ======================================================================
   * HÀM ĐỌC / LƯU DỮ LIỆU & PHÂN CÔNG SALES PHỤ TRÁCH TUYẾN
   * ====================================================================== */

  function getSalesRepInfo(recOrId) {
    var repId = '';
    if (typeof recOrId === 'string') {
      repId = recOrId;
    } else if (recOrId && typeof recOrId === 'object') {
      if (recOrId.assignedSales) {
        repId = recOrId.assignedSales;
      } else {
        var vol = Number(recOrId.expectedVolume) || 0;
        var isRoute1 = recOrId.routeGroup === 'Q12_HM' || recOrId.region === 'Quận 12' || recOrId.region === 'Hóc Môn';
        if (vol >= 1000) repId = 'KAM_VIET';
        else if (isRoute1) repId = 'SALE_TUAN';
        else repId = 'SALE_NAM';
      }
    }
    return SALES_REPS.find(function (s) { return s.id === repId; }) || SALES_REPS[1];
  }

  function ensureSalesAssigned(list) {
    if (!Array.isArray(list)) return [];
    list.forEach(function (r) {
      if (!r.assignedSales) {
        r.assignedSales = getSalesRepInfo(r).id;
      }
      if (!Array.isArray(r.orderHistory)) {
        r.orderHistory = [];
      }
      if (!Array.isArray(r.quoteHistory)) {
        r.quoteHistory = [];
      }
      // Tự động phục hồi lịch sử đơn hàng cho các Deal đã chốt đơn hoặc đã tạo đơn ở phiên bản trước
      if ((Number(r.orderCount) > 0 || r.status === 'Đã chốt đơn') && r.orderHistory.length === 0) {
        try {
          var defItems = getDefaultOrderItemsForRecord(r);
          var calc = calculateMultiProductOrder(defItems, { policy: r.policy });
          var mappedLines = calc.lines.map(function (ln) {
            return {
              sku: ln.sku,
              name: ln.name,
              qty: ln.qty,
              unitPrice: ln.netUnitPrice,
              subtotal: ln.lineRevenue
            };
          });
          var latestDate = r.lastOrderDate || addDaysIso(0);
          var isPaidNow = String(r.paymentStatus || '').indexOf('Đã thu') !== -1 || calc.creditDays === 0;
          var count = Math.max(1, Number(r.orderCount) || 1);
          var cumRev = Number(r.cumulativeRevenue) || calc.totalRevenue || 0;

          r.orderHistory.push({
            orderId: 'B2B-' + r.code + '-' + String(count).padStart(2, '0'),
            orderDate: latestDate,
            orderDateTime: latestDate + ' 09:30:00',
            status: isPaidNow ? 'paid' : 'pending',
            qty: calc.totalVolume || Number(r.expectedVolume) || 0,
            unitPrice: calc.avgNetUnitPrice || 0,
            totalAmount: calc.totalRevenue || cumRev,
            items: mappedLines,
            creditDays: calc.creditDays,
            creditDueDate: r.creditDueDate || (calc.creditDays > 0 ? addDaysIso(calc.creditDays) : latestDate),
            paymentStatus: r.paymentStatus || (calc.creditDays > 0 ? 'Trong hạn công nợ (' + calc.creditDays + 'N)' : 'Đã thu COD'),
            note: r.lastOrderNote || ''
          });

          if (count > 1 && cumRev > calc.totalRevenue) {
            var prevRev = Math.max(calc.totalRevenue, cumRev - calc.totalRevenue);
            var prevDate = addDaysIso(-(Number(r.reorderCycleDays) || 25));
            r.orderHistory.push({
              orderId: 'B2B-' + r.code + '-01',
              orderDate: prevDate,
              orderDateTime: prevDate + ' 08:30:00',
              status: 'paid',
              qty: Number(r.expectedVolume) || calc.totalVolume || 500,
              unitPrice: Math.round(prevRev / (Number(r.expectedVolume) || calc.totalVolume || 500)),
              totalAmount: prevRev,
              items: getDefaultOrderItemsForRecord({ code: r.code, mainProduct: r.mainProduct, expectedVolume: r.expectedVolume }).map(function (it) {
                var pCfg = getPricingConfig().products.find(function (p) { return p.code === it.sku; });
                var uPrice = pCfg ? pCfg.tier1BasePrice : 20000;
                return {
                  sku: it.sku,
                  name: pCfg ? pCfg.name : it.sku,
                  qty: it.qty,
                  unitPrice: uPrice,
                  subtotal: it.qty * uPrice
                };
              }),
              creditDays: 0,
              creditDueDate: prevDate,
              paymentStatus: 'Đã thu đủ (' + prevDate + ')',
              note: 'Đơn đặt hàng kỳ trước'
            });
          }
        } catch (errRestore) {}
      }

      // Tự động phục hồi lịch sử báo giá cơ sở cho các Deal ở Bước 5 (Đang báo giá) hoặc Bước 6 (Đã chốt đơn)
      if ((r.status === 'Đang báo giá / Thương lượng' || r.status === 'Đã chốt đơn' || (Array.isArray(r.orderHistory) && r.orderHistory.length > 0)) && r.quoteHistory.length === 0) {
        try {
          var qDefItems = getDefaultOrderItemsForRecord(r);
          var qCalc = calculateMultiProductOrder(qDefItems, { policy: r.policy });
          var qDate = r.lastQuoteDate || r.lastOrderDate || r.sampleSentDate || addDaysIso(0);
          var qExp = addDaysIso(15);
          var isWon = r.status === 'Đã chốt đơn' || (Array.isArray(r.orderHistory) && r.orderHistory.length > 0);
          var vatPctInit = 8;
          var subTot = qCalc.totalRevenue || 0;
          var vatAmt = Math.round(subTot * (vatPctInit / 100));
          var totVat = subTot + vatAmt;

          r.quoteHistory.push({
            quoteId: 'BG-' + r.code + '-' + String(qDate).replace(/-/g, '') + '-01',
            quoteDate: qDate,
            quoteDateTime: qDate + ' 09:00:00',
            validDays: 15,
            validText: '15 ngày',
            expiryDate: qExp,
            status: isWon ? 'accepted' : 'sent',
            channel: 'Báo giá chuẩn B2B',
            tierMode: qCalc.mode || 'COMBINED_VOL',
            tierCode: qCalc.effectiveOrderTier ? qCalc.effectiveOrderTier.code : 'TIER-1',
            tierLabel: qCalc.effectiveOrderTier ? qCalc.effectiveOrderTier.shortLabel : 'Bậc 1',
            discountPct: qCalc.effectiveDiscountPct || 0,
            totalVolume: qCalc.totalVolume || Number(r.expectedVolume) || 0,
            baseOrderValue: qCalc.baseOrderValue || subTot,
            totalDiscountSaved: qCalc.totalDiscountSaved || 0,
            subTotal: subTot,
            vatPct: vatPctInit,
            vatAmount: vatAmt,
            totalWithVat: totVat,
            netProfit: qCalc.totalNetProfit || 0,
            marginPct: qCalc.weightedMarginPct || 0,
            creditDays: qCalc.creditDays || 0,
            policy: r.policy || 'COD',
            truckSchedule: getRecommendedTruckSchedule(r),
            items: qCalc.lines.map(function (ln) {
              return {
                sku: ln.sku,
                name: ln.name,
                qty: ln.qty,
                basePrice: ln.basePrice,
                discountPct: ln.discountPct,
                netUnitPrice: ln.netUnitPrice,
                subtotal: ln.lineRevenue
              };
            }),
            note: r.notes || '',
            convertedOrderId: (isWon && r.orderHistory && r.orderHistory[0]) ? r.orderHistory[0].orderId : null
          });
        } catch (errQRestore) {}
      }
    });
    return list;
  }

  function getRecords() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY_CRM);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return ensureSalesAssigned(parsed);
      }
    } catch (e) {}
    return ensureSalesAssigned(JSON.parse(JSON.stringify(DEFAULT_CRM_RECORDS)));
  }

  var _syncSettingsTimer = null;

  async function upsertSettingToSupabase(key, valObj) {
    var sb = window.supabaseClient;
    if (!sb || typeof sb.from !== 'function') return false;
    var strVal = typeof valObj === 'string' ? valObj : JSON.stringify(valObj);
    try {
      var { data: existing } = await sb.from('settings').select('key').eq('key', key).maybeSingle();
      if (existing && existing.key) {
        var { error: updErr } = await sb.from('settings').update({ value: strVal }).eq('key', key);
        if (!updErr) return true;
      } else {
        var { error: insErr } = await sb.from('settings').insert([{ key: key, value: strVal }]);
        if (!insErr) return true;
      }
    } catch (e) {
      console.warn('upsertSettingToSupabase warning (' + key + '):', e);
    }
    return false;
  }

  function scheduleCloudSync() {
    if (_syncSettingsTimer) clearTimeout(_syncSettingsTimer);
    _syncSettingsTimer = setTimeout(function () {
      try {
        var rawRecs = localStorage.getItem(STORAGE_KEY_CRM);
        var rawCfg = localStorage.getItem(STORAGE_KEY_PRICING);
        if (rawRecs) upsertSettingToSupabase(STORAGE_KEY_CRM, rawRecs);
        if (rawCfg) upsertSettingToSupabase(STORAGE_KEY_PRICING, rawCfg);
      } catch (e) {}
    }, 350);
  }

  function saveRecords(records, skipCloud) {
    try {
      localStorage.setItem(STORAGE_KEY_CRM, JSON.stringify(ensureSalesAssigned(records)));
      if (!skipCloud) scheduleCloudSync();
    } catch (e) {}
  }

  function resetDefaultRecords() {
    var fresh = ensureSalesAssigned(JSON.parse(JSON.stringify(DEFAULT_CRM_RECORDS)));
    saveRecords(fresh);
    return fresh;
  }

  function exportBackupPayload() {
    var records = getRecords();
    var pricing = getPricingConfig();
    return {
      schemaVersion: '4.0-kanban-7step-b2b',
      exportedAt: new Date().toISOString(),
      company: 'Băng Keo Vũ Gia Phát — CRM B2B Pipeline',
      totalRecords: records.length,
      records: records,
      pricingConfig: pricing
    };
  }

  function importBackupPayload(payload) {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, error: 'Dữ liệu JSON không hợp lệ.' };
    }
    var records = Array.isArray(payload) ? payload : payload.records;
    if (!Array.isArray(records) || records.length === 0) {
      return { ok: false, error: 'File JSON không chứa danh sách khách hàng B2B hợp lệ.' };
    }
    saveRecords(records);
    if (payload.pricingConfig && Array.isArray(payload.pricingConfig.products)) {
      savePricingConfig(payload.pricingConfig);
    }
    return { ok: true, count: records.length };
  }

  function addActivity(code, type, note) {
    var list = getRecords();
    var rec = list.find(function (r) { return r.code === code; });
    if (!rec) return null;
    if (!Array.isArray(rec.activities)) rec.activities = [];
    var now = new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var timeStr = pad(now.getHours()) + ':' + pad(now.getMinutes()) + ' - ' +
                  pad(now.getDate()) + '/' + pad(now.getMonth() + 1) + '/' + now.getFullYear();
    rec.activities.unshift({
      time: timeStr,
      type: type || 'Ghi chú CRM',
      note: note || ''
    });
    saveRecords(list);
    return rec;
  }

  function getPricingConfig() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY_PRICING);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.products)) {
          if (!parsed.multiProductTierMode) parsed.multiProductTierMode = DEFAULT_PRICING_CONFIG.multiProductTierMode;
          if (!parsed.tier2MinOrderValue) parsed.tier2MinOrderValue = DEFAULT_PRICING_CONFIG.tier2MinOrderValue;
          if (!parsed.tier3MinOrderValue) parsed.tier3MinOrderValue = DEFAULT_PRICING_CONFIG.tier3MinOrderValue;
          return parsed;
        }
      }
    } catch (e) {}
    return JSON.parse(JSON.stringify(DEFAULT_PRICING_CONFIG));
  }

  function savePricingConfig(cfg, skipCloud) {
    try {
      localStorage.setItem(STORAGE_KEY_PRICING, JSON.stringify(cfg));
      if (!skipCloud) scheduleCloudSync();
    } catch (e) {}
  }

  /* ======================================================================
   * HÀM PHÂN BẬC MOQ, LỊCH XE & KIỂM TOÁN CÔNG NỢ
   * ====================================================================== */

  function getTierInfo(volume) {
    var v = Number(volume) || 0;
    if (v >= 800) {
      return {
        code: 'TIER-3',
        name: 'Bậc 3: 800 - 1.000 cuộn',
        shortLabel: 'Bậc 3 (800-1.000c)',
        badgeCls: 'bg-success-subtle text-success-emphasis border border-success-subtle',
        maxCreditDays: 30,
        recommendation: 'Giá Đại lý cấp 1; Công nợ 30 ngày theo HĐ nguyên tắc; Ưu tiên lịch xe tải tận kho.'
      };
    }
    if (v >= 500) {
      return {
        code: 'TIER-2',
        name: 'Bậc 2: 500 - 799 cuộn',
        shortLabel: 'Bậc 2 (500-799c)',
        badgeCls: 'bg-primary-subtle text-primary-emphasis border border-primary-subtle',
        maxCreditDays: 15,
        recommendation: 'Hưởng CK Bậc 2; Công nợ gối đầu 15 ngày; Miễn phí giao ghép chuyến Thứ 3 - Thứ 5 - Thứ 7.'
      };
    }
    return {
      code: 'TIER-1',
      name: 'Bậc 1: 300 - 499 cuộn',
      shortLabel: 'Bậc 1 (<500c)',
      badgeCls: 'bg-warning-subtle text-warning-emphasis border border-warning-subtle',
      maxCreditDays: 0,
      recommendation: 'Giá sỉ cơ sở (0% CK); Thanh toán COD hoặc gối đầu tối đa 7 ngày; Ghép chuyến báo trước 1-2 ngày.'
    };
  }

  function getRecommendedTruckSchedule(rec) {
    if (rec.region === 'Bình Dương') return 'Thứ 3 cố định (Tuyến Dĩ An - Sóng Thần)';
    if (rec.region === 'Long An') return 'Thứ 7 cố định (Tuyến Bến Lức - Thủ Thừa)';
    if (rec.region === 'TP.HCM (KCN)') return 'Thứ 5 cố định (Tuyến KCN Vĩnh Lộc - Bình Chánh)';
    if (rec.region === 'Hóc Môn') return 'Thứ 4 (Sample) & Thứ 5 (Xe tải ghép chuyến QL22 - Bà Điểm)';
    return 'Thứ 2 (Sample) & Thứ 5 (Xe tải ghép chuyến Q12 - QL1A)';
  }

  function auditRecord(rec) {
    var v = Number(rec.expectedVolume) || 0;
    var tier = getTierInfo(v);
    var pol = String(rec.policy || '').toLowerCase();
    var hasCreditOrAgency = pol.indexOf('công nợ') !== -1 || pol.indexOf('đại lý') !== -1;
    var isRisk = v < 500 && hasCreditOrAgency;
    var upsellNeeded = isRisk ? Math.max(0, 500 - v) : 0;

    var action = 'Đúng chuẩn định mức MOQ';
    if (isRisk) {
      if (rec.code === 'KH04') {
        action = 'Chuyển sang COD hoặc yêu cầu nâng đơn thêm 100 cuộn/tháng để giữ Công nợ gối đầu 15 ngày.';
      } else if (rec.code === 'KH07') {
        action = 'Yêu cầu gom đơn tối thiểu 500 cuộn/lần giao để áp dụng Công nợ gối đầu 15 ngày.';
      } else if (rec.code === 'KH12') {
        action = 'Áp dụng giá sỉ Bậc 1 (COD); chỉ mở chiết khấu Đại lý bao bì khi cam kết lấy đủ 500 cuộn/tháng.';
      } else if (rec.code === 'KH14') {
        action = 'Đơn 350 cuộn chỉ áp dụng thanh toán ngay khi nhận hàng (COD); nâng thêm 150 cuộn nếu muốn công nợ.';
      } else if (rec.code === 'KH17') {
        action = 'Gợi ý chốt đơn 500 cuộn/lần (tăng 50 cuộn) để vừa miễn phí ghép chuyến QL22 vừa mở công nợ 15 ngày.';
      } else {
        action = 'Chuyển sang COD hoặc đàm phán nâng thêm ' + upsellNeeded + ' cuộn/tháng để đạt chuẩn Bậc 2 (500 cuộn).';
      }
    }

    return {
      tier: tier,
      isRisk: isRisk,
      auditLabel: isRisk ? 'CẢNH BÁO: Lệch chuẩn Bậc 1 (Rủi ro công nợ)' : 'Hợp lệ (' + tier.code + ')',
      upsellNeeded: upsellNeeded,
      negotiationAction: action,
      truckSchedule: getRecommendedTruckSchedule(rec)
    };
  }

  /* ======================================================================
   * HÀM THỐNG KÊ TỔNG HỢP DASHBOARD & ĐỊNH LƯỢNG
   * ====================================================================== */

  function isSampleSent(rec) {
    return (rec.sampleResult && rec.sampleResult !== 'Chưa gửi') ||
           rec.status === 'Đã gửi Sample Kit' ||
           rec.status === 'Đang báo giá / Thương lượng' ||
           rec.status === 'Đã chốt đơn' ||
           Boolean(rec.sampleSentDate);
  }

  function isConverted(rec) {
    return rec.status === 'Đã chốt đơn';
  }

  function computeRegionalStats(records) {
    var list = records || getRecords();
    var map = {};
    REGIONS.forEach(function (r) {
      map[r] = { region: r, count: 0, volume: 0, sampleSent: 0, converted: 0 };
    });

    var total = { region: 'TỔNG TOÀN TUYẾN', count: 0, volume: 0, sampleSent: 0, converted: 0 };

    list.forEach(function (rec) {
      var r = map[rec.region] ? rec.region : 'Quận 12';
      var vol = Number(rec.expectedVolume) || 0;
      map[r].count++;
      map[r].volume += vol;
      if (isSampleSent(rec)) map[r].sampleSent++;
      if (isConverted(rec)) map[r].converted++;

      total.count++;
      total.volume += vol;
      if (isSampleSent(rec)) total.sampleSent++;
      if (isConverted(rec)) total.converted++;
    });

    return {
      rows: REGIONS.map(function (r) { return map[r]; }),
      total: total
    };
  }

  function computeIndustryStats(records) {
    var list = records || getRecords();
    var map = {};
    INDUSTRIES.forEach(function (ind) {
      map[ind] = { industry: ind, countQ12HM: 0, countBDBCLA: 0, totalCount: 0, totalVolume: 0 };
    });

    var total = { industry: 'TỔNG CỘNG', countQ12HM: 0, countBDBCLA: 0, totalCount: 0, totalVolume: 0 };

    list.forEach(function (rec) {
      var ind = map[rec.industry] ? rec.industry : 'Logistics & Kho vận';
      var vol = Number(rec.expectedVolume) || 0;
      var isRoute1 = rec.routeGroup === 'Q12_HM' || rec.region === 'Quận 12' || rec.region === 'Hóc Môn';
      if (isRoute1) {
        map[ind].countQ12HM++;
        total.countQ12HM++;
      } else {
        map[ind].countBDBCLA++;
        total.countBDBCLA++;
      }
      map[ind].totalCount++;
      map[ind].totalVolume += vol;

      total.totalCount++;
      total.totalVolume += vol;
    });

    return {
      rows: INDUSTRIES.map(function (ind) { return map[ind]; }),
      total: total
    };
  }

  function computePipelineStats(records) {
    var list = records || getRecords();
    var map = {};
    PIPELINE_STAGES.forEach(function (st) {
      var meta = STAGE_META[st] || { probPct: 0 };
      map[st] = {
        stage: st,
        winProbPct: meta.probPct,
        countQ12HM: 0,
        countBDBCLA: 0,
        totalCount: 0,
        volume: 0,
        monthlyRevenue: 0,
        weightedRevenue: 0,
        monthlyNetProfit: 0,
        weightedNetProfit: 0,
        pct: 0
      };
    });

    var totalCount = list.length || 1;
    var totalQ12HM = 0;
    var totalBDBCLA = 0;
    var totalVolume = 0;
    var totalMonthlyRev = 0;
    var totalWeightedRev = 0;
    var totalMonthlyProfit = 0;
    var totalWeightedProfit = 0;

    list.forEach(function (rec) {
      var st = map[rec.status] ? rec.status : 'Chưa gọi';
      var isRoute1 = rec.routeGroup === 'Q12_HM' || rec.region === 'Quận 12' || rec.region === 'Hóc Môn';
      var vol = Number(rec.expectedVolume) || 0;
      var fin = estimateDealFinancials(rec);

      if (isRoute1) {
        map[st].countQ12HM++;
        totalQ12HM++;
      } else {
        map[st].countBDBCLA++;
        totalBDBCLA++;
      }
      map[st].totalCount++;
      map[st].volume += vol;
      map[st].monthlyRevenue += fin.monthlyRevenue;
      map[st].weightedRevenue += fin.weightedRevenue;
      map[st].monthlyNetProfit += fin.monthlyNetProfit;
      map[st].weightedNetProfit += fin.weightedNetProfit;

      totalVolume += vol;
      totalMonthlyRev += fin.monthlyRevenue;
      totalWeightedRev += fin.weightedRevenue;
      totalMonthlyProfit += fin.monthlyNetProfit;
      totalWeightedProfit += fin.weightedNetProfit;
    });

    var rows = PIPELINE_STAGES.map(function (st) {
      var item = map[st];
      item.pct = Math.round((item.totalCount / totalCount) * 1000) / 10;
      return item;
    });

    return {
      rows: rows,
      total: {
        stage: 'TỔNG CỘNG TOÀN PHỄU',
        countQ12HM: totalQ12HM,
        countBDBCLA: totalBDBCLA,
        totalCount: list.length,
        volume: totalVolume,
        monthlyRevenue: totalMonthlyRev,
        weightedRevenue: totalWeightedRev,
        monthlyNetProfit: totalMonthlyProfit,
        weightedNetProfit: totalWeightedProfit,
        pct: 100
      }
    };
  }

  function computeLostReasonStats(records) {
    var list = records || getRecords();
    var lostList = list.filter(function (r) { return r.status === 'Chưa có nhu cầu'; });
    var map = {};
    LOST_REASONS.forEach(function (rs) {
      map[rs] = { reason: rs, count: 0, volume: 0 };
    });
    lostList.forEach(function (r) {
      var rs = r.lostReason && map[r.lostReason] ? r.lostReason : LOST_REASONS[0];
      map[rs].count++;
      map[rs].volume += (Number(r.expectedVolume) || 0);
    });
    return {
      totalLost: lostList.length,
      totalLostVolume: lostList.reduce(function (s, r) { return s + (Number(r.expectedVolume) || 0); }, 0),
      rows: LOST_REASONS.map(function (rs) { return map[rs]; })
    };
  }

  function computeQuantitativeMetrics(records) {
    var list = records || getRecords();
    var vols = list.map(function (r) { return Number(r.expectedVolume) || 0; }).sort(function (a, b) { return a - b; });
    var n = vols.length;
    if (!n) {
      return { count: 0, sum: 0, mean: 0, median: 0, min: 0, max: 0, stdDev: 0, innerMean: 0, kcnMean: 0 };
    }
    var sum = vols.reduce(function (a, b) { return a + b; }, 0);
    var mean = sum / n;
    var mid = Math.floor(n / 2);
    var median = n % 2 === 0 ? (vols[mid - 1] + vols[mid]) / 2 : vols[mid];
    var min = vols[0];
    var max = vols[n - 1];

    var variance = vols.reduce(function (acc, v) {
      return acc + Math.pow(v - mean, 2);
    }, 0) / n;
    var stdDev = Math.sqrt(variance);

    var innerVols = list.filter(function (r) { return r.region === 'Quận 12' || r.region === 'Hóc Môn'; });
    var kcnVols = list.filter(function (r) { return r.region !== 'Quận 12' && r.region !== 'Hóc Môn'; });
    var innerMean = innerVols.length ? innerVols.reduce(function (a, r) { return a + (Number(r.expectedVolume) || 0); }, 0) / innerVols.length : 0;
    var kcnMean = kcnVols.length ? kcnVols.reduce(function (a, r) { return a + (Number(r.expectedVolume) || 0); }, 0) / kcnVols.length : 0;

    return {
      count: n,
      sum: sum,
      mean: Math.round(mean * 10) / 10,
      median: Math.round(median * 10) / 10,
      min: min,
      max: max,
      stdDev: Math.round(stdDev * 10) / 10,
      innerMean: Math.round(innerMean * 10) / 10,
      kcnMean: Math.round(kcnMean * 10) / 10
    };
  }

  function computeTierDistribution(records) {
    var list = records || getRecords();
    var totalCount = list.length || 1;
    var totalVol = list.reduce(function (s, r) { return s + (Number(r.expectedVolume) || 0); }, 0) || 1;

    var tiers = {
      'TIER-1': { code: 'TIER-1', label: 'Bậc 1: 300 - 499 cuộn', count: 0, volume: 0, discountPct: 0, creditDays: 0, terms: 'Giá sỉ cơ sở (0% CK); Thanh toán COD hoặc gối đầu tối đa 7 ngày; Ghép chuyến xe tải báo trước 1-2 ngày.' },
      'TIER-2': { code: 'TIER-2', label: 'Bậc 2: 500 - 799 cuộn', count: 0, volume: 0, discountPct: 4, creditDays: 15, terms: 'Chiết khấu Bậc 2; Công nợ gối đầu 15 ngày; Miễn phí giao ghép chuyến cố định Thứ 3 - Thứ 5 - Thứ 7.' },
      'TIER-3': { code: 'TIER-3', label: 'Bậc 3: 800 - 1.000 cuộn', count: 0, volume: 0, discountPct: 8, creditDays: 30, terms: 'Chiết khấu Bậc 3 / Đại lý cấp 1; Công nợ 30 ngày theo hợp đồng nguyên tắc; Ưu tiên lịch xe tải tận kho.' }
    };

    list.forEach(function (r) {
      var v = Number(r.expectedVolume) || 0;
      var t = getTierInfo(v).code;
      tiers[t].count++;
      tiers[t].volume += v;
    });

    return ['TIER-1', 'TIER-2', 'TIER-3'].map(function (k) {
      var item = tiers[k];
      item.countPct = Math.round((item.count / totalCount) * 1000) / 10;
      item.volumePct = Math.round((item.volume / totalVol) * 1000) / 10;
      item.avgVolume = item.count ? Math.round(item.volume / item.count) : 0;
      return item;
    });
  }

  function getKeyAccounts(records) {
    var list = records || getRecords();
    var totalVol = list.reduce(function (s, r) { return s + (Number(r.expectedVolume) || 0); }, 0) || 1;
    var playbooks = {
      'KH06': 'Tuyến Thứ 5 (Quận 12): Gửi mẫu băng keo OPP chịu ẩm kho mát + chào hợp đồng công nợ 30 ngày.',
      'KH11': 'Tuyến Thứ 5 (Quận 12): Đề xuất làm NCC chiến lược bán kèm thùng carton với chiết khấu Đại lý Bậc 3.',
      'BD01': 'Tuyến Thứ 3 (Bình Dương): Gửi mẫu PE quấn pallet chuẩn lõi mỏng tại Sóng Thần 2 + công nợ 30 ngày.',
      'BD03': 'Tuyến Thứ 3 (Bình Dương): Chào bộ phận Vật tư Gemadept hồ sơ năng lực + Sample Kit PE quấn máy/tay.',
      'BC01': 'Tuyến Thứ 5 (KCN Vĩnh Lộc): Chào P. Thu mua Cholimex bộ mẫu OPP đủ yard đóng thùng xuất khẩu.'
    };

    return list
      .filter(function (r) { return (Number(r.expectedVolume) || 0) >= 1000; })
      .map(function (r) {
        var v = Number(r.expectedVolume) || 0;
        return {
          record: r,
          sharePct: Math.round((v / totalVol) * 1000) / 10,
          tier: getTierInfo(v),
          playbook: playbooks[r.code] || (getRecommendedTruckSchedule(r) + ': Gửi Sample Kit + Chào hợp đồng nguyên tắc công nợ 30 ngày.')
        };
      });
  }

  function addDaysIso(days) {
    var d = new Date();
    d.setDate(d.getDate() + (Number(days) || 0));
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /**
   * Suy luận cơ cấu Giỏ hàng Đa sản phẩm mặc định (Order Items) từ hồ sơ khách hàng
   * nếu khách hàng chưa khai báo chi tiết từng dòng sản phẩm (rec.orderItems).
   */
  function getDefaultOrderItemsForRecord(rec) {
    if (rec && Array.isArray(rec.orderItems) && rec.orderItems.length > 0) {
      var valid = rec.orderItems.filter(function (it) { return it && it.sku && (Number(it.qty) || 0) > 0; });
      if (valid.length > 0) {
        return JSON.parse(JSON.stringify(valid));
      }
    }

    var vol = Math.max(50, Number(rec && rec.expectedVolume) || 500);
    var skuCode = (rec && rec.primarySku) || 'AUTO';
    var prodStr = String((rec && rec.mainProduct) || '').toLowerCase();

    if (skuCode && skuCode !== 'AUTO' && skuCode !== 'MIX_PE_OPP') {
      return [{ sku: skuCode, qty: vol }];
    }

    var hasPE = prodStr.indexOf('pe') !== -1 || prodStr.indexOf('màng') !== -1;
    var hasOPP = prodStr.indexOf('opp') !== -1 || prodStr.indexOf('băng keo') !== -1 || prodStr.indexOf('đại lý') !== -1;
    var isColdOrHeavy = prodStr.indexOf('lạnh') !== -1 || prodStr.indexOf('ẩm') !== -1 || prodStr.indexOf('nặng') !== -1 || prodStr.indexOf('phân bón') !== -1 || prodStr.indexOf('bao tải') !== -1;
    var isSofaOrWide = prodStr.indexOf('sofa') !== -1 || prodStr.indexOf('nội thất') !== -1 || prodStr.indexOf('khổ rộng') !== -1 || prodStr.indexOf('lớn') !== -1 || prodStr.indexOf('máy') !== -1;
    var isAgency = prodStr.indexOf('đại lý') !== -1;

    var peSku = isSofaOrWide ? 'PE-02' : (isColdOrHeavy ? 'PE-03' : 'PE-01');
    var oppSku = isAgency ? 'OPP-02' : 'OPP-01';

    if ((hasPE && hasOPP) || skuCode === 'MIX_PE_OPP' || (!hasPE && !hasOPP)) {
      var peQty = Math.max(50, Math.round((vol * 0.35) / 10) * 10);
      if (peQty >= vol) peQty = Math.round(vol * 0.35);
      var oppQty = Math.max(0, vol - peQty);
      if (isAgency && oppQty >= 200) {
        var opp1Qty = Math.round((oppQty * 0.6) / 10) * 10;
        var opp2Qty = Math.max(0, oppQty - opp1Qty);
        return [
          { sku: peSku, qty: peQty },
          { sku: 'OPP-01', qty: opp1Qty },
          { sku: 'OPP-02', qty: opp2Qty }
        ];
      }
      return [
        { sku: peSku, qty: peQty },
        { sku: oppSku, qty: oppQty }
      ];
    }

    if (hasPE && !hasOPP) {
      return [{ sku: peSku, qty: vol }];
    }
    return [{ sku: oppSku, qty: vol }];
  }

  /**
   * Động cơ Tính Giá vốn, Báo giá 3 Bậc MOQ, Chi phí Công nợ & Biên Lợi nhuận ròng
   * cho Đơn hàng Đa sản phẩm (Multi-SKU Order).
   *
   * Hỗ trợ 3 phương thức xét Bậc MOQ (mode):
   *   - COMBINED_VOL (Phương án 1 - Khuyến nghị): Gộp tổng số cuộn của tất cả SP trong đơn để xét Bậc MOQ chung.
   *   - MOV_GUARD (Phương án 2): Gộp tổng số cuộn nhưng kèm điều kiện Giá trị đơn tối thiểu (MOV) để chống lách MOQ bằng SP giá rẻ.
   *   - PER_SKU (Phương án 3): Xét Bậc MOQ độc lập trên số lượng của từng mã sản phẩm.
   */
  function calculateMultiProductOrder(items, options) {
    var cfg = getPricingConfig();
    var opts = options || {};
    var mode = opts.mode || cfg.multiProductTierMode || 'COMBINED_VOL';
    var products = cfg.products || [];
    var truckFee = Number(cfg.truckFeePerRoll) || 500;
    var capRateMonthly = Number(cfg.workingCapitalRateMonthly) || 1.2;
    var t2Disc = Number(cfg.tier2DiscountPct) || 4;
    var t3Disc = Number(cfg.tier3DiscountPct) || 8;
    var t2Mov = Number(cfg.tier2MinOrderValue) || 15000000;
    var t3Mov = Number(cfg.tier3MinOrderValue) || 30000000;

    var rawItems = Array.isArray(items) ? items : [];
    var totalVolume = 0;
    var baseOrderValue = 0;

    var normalized = rawItems.map(function (it) {
      var prod = products.find(function (p) { return p.code === it.sku; }) || products[0] || {
        code: it.sku || 'PE-01',
        name: it.name || 'Sản phẩm B2B',
        factoryCost: 92000,
        tier1BasePrice: 115000
      };
      var qty = Math.max(0, Number(it.qty) || 0);
      var basePrice = Number(prod.tier1BasePrice) || 0;
      var factoryCost = Number(prod.factoryCost) || 0;
      totalVolume += qty;
      baseOrderValue += qty * basePrice;
      return {
        sku: prod.code,
        name: prod.name,
        targetIndustries: prod.targetIndustries || '',
        qty: qty,
        factoryCost: factoryCost,
        basePrice: basePrice
      };
    }).filter(function (x) { return x.qty > 0; });

    var combinedTier = getTierInfo(totalVolume);
    var effectiveOrderTier = combinedTier;
    var movDowngradeReason = '';

    if (mode === 'MOV_GUARD') {
      if (combinedTier.code === 'TIER-3' && baseOrderValue < t3Mov) {
        if (totalVolume >= 500 && baseOrderValue >= t2Mov) {
          effectiveOrderTier = getTierInfo(500);
          movDowngradeReason = 'Tổng SL đạt ' + totalVolume + 'c (Bậc 3) nhưng giá trị đơn gốc (' + baseOrderValue.toLocaleString('vi-VN') + 'đ) chưa đạt ngưỡng MOV Bậc 3 (' + t3Mov.toLocaleString('vi-VN') + 'đ) → Áp dụng Bậc 2.';
        } else {
          effectiveOrderTier = getTierInfo(300);
          movDowngradeReason = 'Tổng SL đạt ' + totalVolume + 'c nhưng giá trị đơn gốc (' + baseOrderValue.toLocaleString('vi-VN') + 'đ) chưa đạt ngưỡng MOV Bậc 2 (' + t2Mov.toLocaleString('vi-VN') + 'đ) → Áp dụng Bậc 1 (COD).';
        }
      } else if (combinedTier.code === 'TIER-2' && baseOrderValue < t2Mov) {
        effectiveOrderTier = getTierInfo(300);
        movDowngradeReason = 'Tổng SL đạt ' + totalVolume + 'c (Bậc 2) nhưng giá trị đơn gốc (' + baseOrderValue.toLocaleString('vi-VN') + 'đ) chưa đạt ngưỡng MOV Bậc 2 (' + t2Mov.toLocaleString('vi-VN') + 'đ) → Áp dụng Bậc 1 (COD).';
      }
    }

    // Xác định số ngày công nợ của cả đơn hàng
    var creditDays = effectiveOrderTier.code === 'TIER-3' ? (Number(cfg.tier3CreditDays) || 30) :
                     (effectiveOrderTier.code === 'TIER-2' ? (Number(cfg.tier2CreditDays) || 15) : 0);

    if (typeof opts.creditDays === 'number' && isFinite(opts.creditDays)) {
      creditDays = opts.creditDays;
    } else if (opts.policy) {
      var polLower = String(opts.policy || '').toLowerCase();
      if (polLower.indexOf('cod') !== -1) creditDays = 0;
      else if (polLower.indexOf('30 ngày') !== -1) creditDays = 30;
      else if (polLower.indexOf('15 ngày') !== -1 || polLower.indexOf('gối đầu') !== -1) creditDays = Math.max(creditDays, 15);
    }

    var totalRevenue = 0;
    var totalFactoryCost = 0;
    var totalTruckFee = 0;
    var totalCapitalCost = 0;
    var totalNetProfit = 0;
    var totalDiscountSaved = 0;

    var lineRows = normalized.map(function (line) {
      var lineTier = mode === 'PER_SKU' ? getTierInfo(line.qty) : effectiveOrderTier;
      var discPct = lineTier.code === 'TIER-3' ? t3Disc : (lineTier.code === 'TIER-2' ? t2Disc : 0);
      var netUnitPrice = Math.round(line.basePrice * (1 - discPct / 100));
      var capitalCostPerRoll = Math.round(netUnitPrice * (capRateMonthly / 100) * (creditDays / 30));
      var netProfitPerRoll = netUnitPrice - line.factoryCost - truckFee - capitalCostPerRoll;
      var lineMarginPct = netUnitPrice > 0 ? Math.round((netProfitPerRoll / netUnitPrice) * 1000) / 10 : 0;

      var lineRevenue = line.qty * netUnitPrice;
      var lineBaseRevenue = line.qty * line.basePrice;
      var lineFactoryCost = line.qty * line.factoryCost;
      var lineTruckCost = line.qty * truckFee;
      var lineCapitalCost = line.qty * capitalCostPerRoll;
      var lineNetProfit = line.qty * netProfitPerRoll;

      totalRevenue += lineRevenue;
      totalFactoryCost += lineFactoryCost;
      totalTruckFee += lineTruckCost;
      totalCapitalCost += lineCapitalCost;
      totalNetProfit += lineNetProfit;
      totalDiscountSaved += (lineBaseRevenue - lineRevenue);

      return {
        sku: line.sku,
        name: line.name,
        targetIndustries: line.targetIndustries,
        qty: line.qty,
        tier: lineTier,
        factoryCost: line.factoryCost,
        basePrice: line.basePrice,
        discountPct: discPct,
        netUnitPrice: netUnitPrice,
        truckFeePerRoll: truckFee,
        capitalCostPerRoll: capitalCostPerRoll,
        netProfitPerRoll: netProfitPerRoll,
        lineMarginPct: lineMarginPct,
        lineRevenue: lineRevenue,
        lineFactoryCost: lineFactoryCost,
        lineTruckCost: lineTruckCost,
        lineCapitalCost: lineCapitalCost,
        lineNetProfit: lineNetProfit
      };
    });

    var avgNetUnitPrice = totalVolume > 0 ? Math.round(totalRevenue / totalVolume) : 0;
    var avgBaseUnitPrice = totalVolume > 0 ? Math.round(baseOrderValue / totalVolume) : 0;
    var avgFactoryUnitCost = totalVolume > 0 ? Math.round(totalFactoryCost / totalVolume) : 0;
    var avgCapitalCostPerRoll = totalVolume > 0 ? Math.round(totalCapitalCost / totalVolume) : 0;
    var avgNetProfitPerRoll = totalVolume > 0 ? Math.round(totalNetProfit / totalVolume) : 0;
    var effectiveDiscountPct = baseOrderValue > 0 ? Math.round((totalDiscountSaved / baseOrderValue) * 1000) / 10 : 0;
    var weightedMarginPct = totalRevenue > 0 ? Math.round((totalNetProfit / totalRevenue) * 1000) / 10 : 0;

    return {
      mode: mode,
      lines: lineRows,
      totalVolume: totalVolume,
      combinedTier: combinedTier,
      effectiveOrderTier: effectiveOrderTier,
      movDowngradeReason: movDowngradeReason,
      creditDays: creditDays,
      baseOrderValue: baseOrderValue,
      totalDiscountSaved: totalDiscountSaved,
      effectiveDiscountPct: effectiveDiscountPct,
      totalRevenue: totalRevenue,
      totalFactoryCost: totalFactoryCost,
      totalTruckFee: totalTruckFee,
      totalCapitalCost: totalCapitalCost,
      totalNetProfit: totalNetProfit,
      weightedMarginPct: weightedMarginPct,
      avgBaseUnitPrice: avgBaseUnitPrice,
      avgFactoryUnitCost: avgFactoryUnitCost,
      avgNetUnitPrice: avgNetUnitPrice,
      avgCapitalCostPerRoll: avgCapitalCostPerRoll,
      avgNetProfitPerRoll: avgNetProfitPerRoll
    };
  }

  /**
   * Ước tính Doanh thu kỳ vọng (VNĐ/tháng), Doanh thu Trọng số (Weighted Forecast VNĐ),
   * Chi phí vốn công nợ + xe tải và Lợi nhuận Ròng (Net Profit & Net Margin %) của từng Deal.
   * Tự động ưu tiên tính theo Giỏ hàng Đa sản phẩm (rec.orderItems) nếu có.
   */
  function estimateDealFinancials(rec) {
    var cfg = getPricingConfig();
    var meta = STAGE_META[rec.status] || STAGE_META['Chưa gọi'];

    if (rec && Array.isArray(rec.orderItems) && rec.orderItems.length > 0) {
      var multi = calculateMultiProductOrder(rec.orderItems, { policy: rec.policy });
      if (multi.lines.length > 0 && multi.totalVolume > 0) {
        var skuLabel = multi.lines.length === 1
          ? multi.lines[0].sku
          : ('ĐA SP (' + multi.lines.map(function (l) { return l.sku; }).join('+') + ')');
        return {
          skuCode: skuLabel,
          isMultiProduct: multi.lines.length > 1,
          orderItems: multi.lines,
          multiCalc: multi,
          factoryUnitCost: multi.avgFactoryUnitCost,
          baseUnitPrice: multi.avgBaseUnitPrice,
          discountPct: multi.effectiveDiscountPct,
          netUnitPrice: multi.avgNetUnitPrice,
          truckFeePerRoll: Number(cfg.truckFeePerRoll) || 500,
          creditDays: multi.creditDays,
          capitalCostPerRoll: multi.avgCapitalCostPerRoll,
          netProfitPerRoll: multi.avgNetProfitPerRoll,
          netMarginPct: multi.weightedMarginPct,
          monthlyRevenue: multi.totalRevenue,
          weightedRevenue: Math.round(multi.totalRevenue * meta.prob),
          monthlyNetProfit: multi.totalNetProfit,
          weightedNetProfit: Math.round(multi.totalNetProfit * meta.prob),
          winProbPct: meta.probPct,
          stageMeta: meta
        };
      }
    }

    var vol = Number(rec.expectedVolume) || 0;
    var tier = getTierInfo(vol);
    var discPct = tier.code === 'TIER-3' ? (Number(cfg.tier3DiscountPct) || 8) :
                  (tier.code === 'TIER-2' ? (Number(cfg.tier2DiscountPct) || 4) : 0);

    var products = cfg.products || [];
    var pePrice = (products[0] && Number(products[0].tier1BasePrice)) || 108000;
    var peCost = (products[0] && Number(products[0].factoryCost)) || 86000;
    var oppPrice = (products[3] && Number(products[3].tier1BasePrice)) || 11500;
    var oppCost = (products[3] && Number(products[3].factoryCost)) || 8800;

    var baseBlendPrice = Math.round(pePrice * 0.35 + oppPrice * 0.65);
    var baseBlendCost = Math.round(peCost * 0.35 + oppCost * 0.65);
    var skuCode = rec.primarySku || 'AUTO';

    var matchedProd = products.find(function (p) { return p.code === skuCode; });
    if (matchedProd) {
      baseBlendPrice = Number(matchedProd.tier1BasePrice) || baseBlendPrice;
      baseBlendCost = Number(matchedProd.factoryCost) || baseBlendCost;
    } else if (skuCode === 'MIX_PE_OPP') {
      baseBlendPrice = Math.round(pePrice * 0.35 + oppPrice * 0.65);
      baseBlendCost = Math.round(peCost * 0.35 + oppCost * 0.65);
    } else {
      var prodStr = String(rec.mainProduct || '').toLowerCase();
      var hasPE = prodStr.indexOf('pe') !== -1 || prodStr.indexOf('màng') !== -1;
      var hasOPP = prodStr.indexOf('opp') !== -1 || prodStr.indexOf('băng keo') !== -1 || prodStr.indexOf('đại lý') !== -1;

      if (hasPE && !hasOPP) {
        if (prodStr.indexOf('lớn') !== -1 || prodStr.indexOf('máy') !== -1 || prodStr.indexOf('sofa') !== -1) {
          baseBlendPrice = (products[1] && Number(products[1].tier1BasePrice)) || 132000;
          baseBlendCost = (products[1] && Number(products[1].factoryCost)) || 105000;
          skuCode = 'PE-02';
        } else {
          baseBlendPrice = pePrice;
          baseBlendCost = peCost;
          skuCode = 'PE-01';
        }
      } else if (!hasPE && hasOPP) {
        baseBlendPrice = (products[4] && Number(products[4].tier1BasePrice)) || 21500;
        baseBlendCost = (products[4] && Number(products[4].factoryCost)) || 16800;
        skuCode = 'OPP-02';
      } else {
        skuCode = 'MIX_PE_OPP';
      }
    }

    var netUnitPrice = Math.round(baseBlendPrice * (1 - discPct / 100));
    var truckFee = Number(cfg.truckFeePerRoll) || 500;
    var capRateMonthly = Number(cfg.workingCapitalRateMonthly) || 1.2;

    // Xác định số ngày công nợ thực tế của Deal
    var creditDays = tier.code === 'TIER-3' ? (Number(cfg.tier3CreditDays) || 30) :
                     (tier.code === 'TIER-2' ? (Number(cfg.tier2CreditDays) || 15) : 0);
    var polLower = String(rec.policy || '').toLowerCase();
    if (polLower.indexOf('cod') !== -1) creditDays = 0;
    else if (polLower.indexOf('30 ngày') !== -1) creditDays = 30;
    else if (polLower.indexOf('15 ngày') !== -1 || polLower.indexOf('gối đầu') !== -1) creditDays = Math.max(creditDays, 15);

    var capitalCostPerRoll = Math.round(netUnitPrice * (capRateMonthly / 100) * (creditDays / 30));
    var netProfitPerRoll = netUnitPrice - baseBlendCost - truckFee - capitalCostPerRoll;
    var netMarginPct = netUnitPrice > 0 ? Math.round((netProfitPerRoll / netUnitPrice) * 1000) / 10 : 0;

    var monthlyRevenue = vol * netUnitPrice;
    var monthlyNetProfit = vol * netProfitPerRoll;
    var weightedRevenue = Math.round(monthlyRevenue * meta.prob);
    var weightedNetProfit = Math.round(monthlyNetProfit * meta.prob);

    var defaultItems = getDefaultOrderItemsForRecord(rec);
    var fallbackMulti = calculateMultiProductOrder(defaultItems, { policy: rec.policy, creditDays: creditDays });

    return {
      skuCode: skuCode,
      isMultiProduct: defaultItems.length > 1,
      orderItems: fallbackMulti.lines,
      multiCalc: fallbackMulti,
      factoryUnitCost: baseBlendCost,
      baseUnitPrice: baseBlendPrice,
      discountPct: discPct,
      netUnitPrice: netUnitPrice,
      truckFeePerRoll: truckFee,
      creditDays: creditDays,
      capitalCostPerRoll: capitalCostPerRoll,
      netProfitPerRoll: netProfitPerRoll,
      netMarginPct: netMarginPct,
      monthlyRevenue: monthlyRevenue,
      weightedRevenue: weightedRevenue,
      monthlyNetProfit: monthlyNetProfit,
      weightedNetProfit: weightedNetProfit,
      winProbPct: meta.probPct,
      stageMeta: meta
    };
  }

  /**
   * Đánh giá trạng thái SLA (Đúng hạn / Hôm nay cần gọi / Quá hạn gọi hoặc Quá 48h test mẫu).
   */
  function evaluateSlaStatus(rec) {
    var todayStr = addDaysIso(0);
    var todayMs = new Date(todayStr + 'T00:00:00').getTime();

    // 1. Kiểm tra quá hạn 48h test mẫu ở Bước 4
    if (rec.status === 'Đã gửi Sample Kit' && rec.sampleSentDate) {
      var sentMs = new Date(rec.sampleSentDate + 'T00:00:00').getTime();
      if (isFinite(sentMs)) {
        var sampleDays = Math.round((todayMs - sentMs) / 86400000);
        if (sampleDays >= 2 && (!rec.sampleResult || rec.sampleResult === 'Đang test tại kho')) {
          return {
            state: 'overdue',
            isUrgent: true,
            daysDiff: sampleDays,
            label: 'Quá ' + (sampleDays * 24) + 'h test mẫu — Gọi ngay!',
            badgeCls: 'bg-danger text-white'
          };
        }
      }
    }

    // 2. Kiểm tra ngày hẹn Follow-up
    if (rec.nextFollowUp) {
      var fMs = new Date(rec.nextFollowUp + 'T00:00:00').getTime();
      if (isFinite(fMs)) {
        var diff = Math.round((fMs - todayMs) / 86400000);
        if (diff < 0 && rec.status !== 'Đã chốt đơn') {
          return {
            state: 'overdue',
            isUrgent: true,
            daysDiff: Math.abs(diff),
            label: 'Quá hạn gọi ' + Math.abs(diff) + ' ngày (' + rec.nextFollowUp + ')',
            badgeCls: 'bg-danger text-white'
          };
        }
        if (diff === 0) {
          return {
            state: 'today',
            isUrgent: true,
            daysDiff: 0,
            label: 'Hôm nay cần gọi Follow-up',
            badgeCls: 'bg-warning text-dark'
          };
        }
        if (rec.status === 'Đã chốt đơn') {
          return {
            state: diff <= 3 ? 'today' : 'scheduled',
            isUrgent: diff <= 3,
            daysDiff: diff,
            label: diff <= 0 ? 'Đến kỳ Tái đặt hàng (Re-order)' : ('Re-order sau ' + diff + ' ngày'),
            badgeCls: diff <= 3 ? 'bg-warning text-dark' : 'bg-success-subtle text-success-emphasis'
          };
        }
        return {
          state: 'scheduled',
          isUrgent: false,
          daysDiff: diff,
          label: 'Hẹn gọi: ' + rec.nextFollowUp,
          badgeCls: 'bg-info-subtle text-info-emphasis'
        };
      }
    }

    return {
      state: 'none',
      isUrgent: false,
      daysDiff: 0,
      label: '',
      badgeCls: ''
    };
  }

  /**
   * Tổng hợp KPI Hiệu suất Đội ngũ Sales B2B theo Tuyến & Key Account.
   */
  function computeSalesRepStats(records) {
    var list = records || getRecords();
    var map = {};
    SALES_REPS.forEach(function (rep) {
      map[rep.id] = {
        rep: rep,
        totalDeals: 0,
        totalVolume: 0,
        sampleSentCount: 0,
        quotingCount: 0,
        wonCount: 0,
        wonVolume: 0,
        overdueSlaCount: 0,
        monthlyRevenue: 0,
        weightedRevenue: 0,
        monthlyNetProfit: 0,
        weightedNetProfit: 0
      };
    });

    list.forEach(function (rec) {
      var repInfo = getSalesRepInfo(rec);
      var bucket = map[repInfo.id] || map[SALES_REPS[1].id];
      var vol = Number(rec.expectedVolume) || 0;
      var fin = estimateDealFinancials(rec);
      var sla = evaluateSlaStatus(rec);

      bucket.totalDeals++;
      bucket.totalVolume += vol;
      if (isSampleSent(rec)) bucket.sampleSentCount++;
      if (rec.status === 'Đang báo giá / Thương lượng') bucket.quotingCount++;
      if (rec.status === 'Đã chốt đơn') {
        bucket.wonCount++;
        bucket.wonVolume += vol;
      }
      if (sla.state === 'overdue') bucket.overdueSlaCount++;
      bucket.monthlyRevenue += fin.monthlyRevenue;
      bucket.weightedRevenue += fin.weightedRevenue;
      bucket.monthlyNetProfit += fin.monthlyNetProfit;
      bucket.weightedNetProfit += fin.weightedNetProfit;
    });

    var rows = SALES_REPS.map(function (rep) {
      var item = map[rep.id];
      item.sampleRatePct = item.totalDeals ? Math.round((item.sampleSentCount / item.totalDeals) * 1000) / 10 : 0;
      item.winRatePct = item.totalDeals ? Math.round((item.wonCount / item.totalDeals) * 1000) / 10 : 0;
      item.targetPct = rep.targetVolume ? Math.round((item.wonVolume / rep.targetVolume) * 1000) / 10 : 0;
      return item;
    });

    return {
      rows: rows
    };
  }

  /* ======================================================================
   * CẦU NỐI ĐỒNG BỘ 2 CHIỀU: CRM B2B <-> PHÂN HỆ ĐƠN HÀNG SUPABASE (#/orders)
   * ====================================================================== */

  var _cachedSkuMap = null;

  function extractCrmCodeFromText(text) {
    if (!text) return null;
    var m = String(text).match(/\[((?:KH|BD|BC|LA|WEB)\d{2,3})\]/i);
    if (m && m[1]) return m[1].toUpperCase();
    var m2 = String(text).match(/^((?:kh|bd|bc|la|web)\d{2,3})@b2b\.vugiaphat\.vn/i);
    if (m2 && m2[1]) return m2[1].toUpperCase();
    return null;
  }

  function findRecordByOrder(orderObj, recordsList) {
    if (!orderObj) return null;
    var list = recordsList || getRecords();
    var ordIdStr = orderObj.id != null ? String(orderObj.id) : '';
    var userIdStr = orderObj.user_id != null ? String(orderObj.user_id) : '';

    // 1. Khớp theo orderId trong orderHistory
    if (ordIdStr) {
      for (var i = 0; i < list.length; i++) {
        var hist = list[i].orderHistory;
        if (Array.isArray(hist)) {
          var foundHist = hist.find(function (h) { return h && String(h.orderId) === ordIdStr; });
          if (foundHist) return { record: list[i], historyItem: foundHist };
        }
      }
    }

    // 2. Khớp theo supabaseUserId
    if (userIdStr) {
      for (var j = 0; j < list.length; j++) {
        if (list[j].supabaseUserId != null && String(list[j].supabaseUserId) === userIdStr) {
          return { record: list[j], historyItem: null };
        }
      }
    }

    // 3. Khớp theo mã [KHxx] trong fullname hoặc email
    var codeFromName = extractCrmCodeFromText(orderObj.fullname) || extractCrmCodeFromText(orderObj.email);
    if (codeFromName) {
      var byCode = list.find(function (r) { return r.code === codeFromName; });
      if (byCode) return { record: byCode, historyItem: null };
    }

    // 4. Khớp theo tên công ty
    if (orderObj.fullname) {
      var cleanFull = String(orderObj.fullname).trim().toLowerCase();
      var byComp = list.find(function (r) {
        return r.company && cleanFull.indexOf(String(r.company).trim().toLowerCase()) !== -1;
      });
      if (byComp) return { record: byComp, historyItem: null };
    }

    return null;
  }

  async function getNextTableId(sb, tableName) {
    try {
      var { data: maxRows } = await sb.from(tableName).select('id').order('id', { ascending: false }).limit(1);
      if (maxRows && maxRows[0] && maxRows[0].id != null && !isNaN(Number(maxRows[0].id))) {
        return Number(maxRows[0].id) + 1;
      }
    } catch (e) {}
    return 1;
  }

  async function insertRowWithAutoId(sb, tableName, payload, selectCols) {
    var sel = selectCols || 'id';
    var res1 = await sb.from(tableName).insert([payload]).select(sel).single();
    if (!res1.error && res1.data) return res1;

    // Nếu lỗi do thiếu id tự tăng hoặc lệch sequence PostgreSQL sau khi import SQLite/seed
    var errMsg = (res1.error && res1.error.message) ? String(res1.error.message).toLowerCase() : '';
    if (errMsg.indexOf('id') !== -1 || errMsg.indexOf('null') !== -1 || errMsg.indexOf('duplicate') !== -1 || errMsg.indexOf('unique') !== -1) {
      var nextId = await getNextTableId(sb, tableName);
      var payloadWithId = Object.assign({ id: nextId }, payload);
      var res2 = await sb.from(tableName).insert([payloadWithId]).select(sel).single();
      if (!res2.error && res2.data) return res2;
      return res2;
    }
    return res1;
  }

  async function insertItemsWithAutoId(sb, tableName, itemsArray) {
    if (!Array.isArray(itemsArray) || !itemsArray.length) return { error: null };
    var res1 = await sb.from(tableName).insert(itemsArray);
    if (!res1.error) return res1;

    var errMsg = (res1.error && res1.error.message) ? String(res1.error.message).toLowerCase() : '';
    if (errMsg.indexOf('id') !== -1 || errMsg.indexOf('null') !== -1 || errMsg.indexOf('duplicate') !== -1 || errMsg.indexOf('unique') !== -1) {
      var nextId = await getNextTableId(sb, tableName);
      var withIds = itemsArray.map(function (it, idx) {
        return Object.assign({ id: nextId + idx }, it);
      });
      return await sb.from(tableName).insert(withIds);
    }
    return res1;
  }

  async function ensureCrmCustomerProfile(rec, customReceiver, customPhone, customAddress) {
    var sb = window.supabaseClient;
    if (!sb || !rec) return null;

    var displayFullname = '[' + rec.code + '] ' + rec.company +
      (customReceiver && customReceiver !== rec.company ? ' (' + customReceiver + ')' : '');
    var b2bEmail = rec.code.toLowerCase() + '@b2b.vugiaphat.vn';
    var phoneVal = customPhone || rec.phone || '';
    var addrVal = customAddress || rec.address || '';

    var fallbackUserId = (Admin.me && Admin.me.id) ? Admin.me.id : null;

    try {
      // 1. Kiểm tra nếu đã lưu supabaseUserId
      if (rec.supabaseUserId) {
        var { data: byId } = await sb.from('profiles').select('id, fullname, email').eq('id', rec.supabaseUserId).maybeSingle();
        if (byId && byId.id) {
          await sb.from('profiles').update({
            fullname: displayFullname,
            phone: phoneVal,
            address: addrVal
          }).eq('id', byId.id);
          return byId.id;
        }
      }

      // 2. Tìm theo email chuẩn B2B hoặc tên có chứa [Mã KH]
      var { data: allProfs } = await sb.from('profiles').select('id, fullname, email, phone, address, is_admin').order('id');
      if (Array.isArray(allProfs) && allProfs.length > 0) {
        var nonAdmin = allProfs.find(function (p) { return Number(p.is_admin) === 0; });
        fallbackUserId = (nonAdmin && nonAdmin.id) || allProfs[0].id || fallbackUserId;

        var matched = allProfs.find(function (p) {
          if (p.email && String(p.email).toLowerCase() === b2bEmail) return true;
          if (p.fullname && String(p.fullname).indexOf('[' + rec.code + ']') !== -1) return true;
          if (p.fullname && rec.company && String(p.fullname).toLowerCase() === String(rec.company).toLowerCase()) return true;
          return false;
        });
        if (matched && matched.id) {
          await sb.from('profiles').update({
            fullname: displayFullname,
            phone: phoneVal || matched.phone || '',
            address: addrVal || matched.address || ''
          }).eq('id', matched.id);
          return matched.id;
        }
      }

      // 3. Tạo mới hồ sơ khách hàng B2B trong bảng profiles (có hỗ trợ tự cấp ID nếu bảng thiếu sequence)
      var baseProfilePayload = {
        fullname: displayFullname,
        email: b2bEmail,
        phone: phoneVal,
        address: addrVal,
        is_admin: 0,
        created_at: new Date().toISOString()
      };

      var insRes = await insertRowWithAutoId(sb, 'profiles', baseProfilePayload, 'id');
      if (insRes && !insRes.error && insRes.data && insRes.data.id) {
        return insRes.data.id;
      }

      // Thử lại không có cột created_at phòng trường hợp schema profiles tối giản
      delete baseProfilePayload.created_at;
      var insRes2 = await insertRowWithAutoId(sb, 'profiles', baseProfilePayload, 'id');
      if (insRes2 && !insRes2.error && insRes2.data && insRes2.data.id) {
        return insRes2.data.id;
      }
    } catch (e) {
      console.warn('ensureCrmCustomerProfile warning:', e);
    }
    // Trả về fallbackUserId hợp lệ để bảng `order` không bao giờ bị lỗi khóa ngoại user_id = null
    return fallbackUserId;
  }

  async function resolveB2BSkuMap() {
    if (_cachedSkuMap && Object.keys(_cachedSkuMap.bySku).length >= 5) {
      return _cachedSkuMap;
    }
    var sb = window.supabaseClient;
    var out = { bySku: {}, byProductId: {}, fallbackProductId: null };
    if (!sb) return out;

    try {
      var cfg = getPricingConfig();
      var b2bProducts = (cfg && cfg.products) || [];
      var { data: dbProds } = await sb.from('product').select('id, name, price, image').order('id');
      if (!Array.isArray(dbProds)) dbProds = [];
      if (dbProds.length > 0) out.fallbackProductId = dbProds[0].id;

      var defaultCatId = 1;
      try {
        var { data: cats } = await sb.from('category').select('id').order('id').limit(1);
        if (cats && cats[0] && cats[0].id) defaultCatId = cats[0].id;
      } catch (ce) {}

      for (var i = 0; i < b2bProducts.length; i++) {
        var bp = b2bProducts[i];
        var sku = bp.code;
        var exact = dbProds.find(function (dp) {
          return dp.name && (dp.name.indexOf('[' + sku + ']') !== -1 || dp.name.toLowerCase() === bp.name.toLowerCase());
        });

        if (exact) {
          out.bySku[sku] = exact.id;
          out.byProductId[exact.id] = sku;
          continue;
        }

        // Thử thêm sản phẩm B2B chuẩn vào bảng product (in_stock: 1 theo chuẩn schema)
        var defaultImg = sku.indexOf('PE') === 0 ? 'Mang_PE1_Active.webp' : 'opp_trong1.webp';
        if (dbProds.length > 0) {
          var sampleProd = dbProds.find(function (dp) {
            var n = String(dp.name || '').toLowerCase();
            return sku.indexOf('PE') === 0 ? (n.indexOf('pe') !== -1 || n.indexOf('màng') !== -1) : (n.indexOf('băng keo') !== -1 || n.indexOf('opp') !== -1);
          });
          if (sampleProd && sampleProd.image) defaultImg = sampleProd.image;
        }

        var prodRes = await insertRowWithAutoId(sb, 'product', {
          name: '[' + sku + '] ' + bp.name,
          price: Number(bp.tier1BasePrice) || 100000,
          image: defaultImg,
          in_stock: 1,
          category_id: defaultCatId
        }, 'id, name');

        if (prodRes && !prodRes.error && prodRes.data && prodRes.data.id) {
          out.bySku[sku] = prodRes.data.id;
          out.byProductId[prodRes.data.id] = sku;
          dbProds.push(prodRes.data);
          if (!out.fallbackProductId) out.fallbackProductId = prodRes.data.id;
        } else {
          // Fallback khớp tương đối theo từ khóa nếu không insert được
          var kwMatch = dbProds.find(function (dp) {
            var n = String(dp.name || '').toLowerCase();
            if (sku === 'PE-02') return n.indexOf('pe') !== -1 && (n.indexOf('khổ') !== -1 || n.indexOf('lớn') !== -1);
            if (sku.indexOf('PE') === 0) return n.indexOf('pe') !== -1 || n.indexOf('màng') !== -1;
            if (sku === 'OPP-02') return (n.indexOf('băng keo') !== -1 || n.indexOf('opp') !== -1) && n.indexOf('200') !== -1;
            return n.indexOf('băng keo') !== -1 || n.indexOf('opp') !== -1;
          }) || dbProds[0];

          if (kwMatch) {
            out.bySku[sku] = kwMatch.id;
            if (!out.byProductId[kwMatch.id]) out.byProductId[kwMatch.id] = sku;
          }
        }
      }

      _cachedSkuMap = out;
    } catch (e) {
      console.warn('resolveB2BSkuMap warning:', e);
    }
    return out;
  }

  async function createLinkedB2BOrder(recCode, ordLines, orderMeta) {
    var list = getRecords();
    var target = list.find(function (r) { return r.code === recCode; });
    if (!target) return { ok: false, error: 'Không tìm thấy khách hàng ' + recCode };

    var meta = orderMeta || {};
    var cleanLines = (Array.isArray(ordLines) ? ordLines : []).map(function (l) {
      var q = Math.max(1, Number(l.qty) || 0);
      var p = Math.max(0, Number(l.unitPrice) || 0);
      return {
        sku: l.sku || 'PE-01',
        name: l.name || l.sku || 'Sản phẩm B2B',
        qty: q,
        unitPrice: p,
        subtotal: q * p
      };
    });

    if (!cleanLines.length) {
      return { ok: false, error: 'Đơn hàng phải có ít nhất 1 mặt hàng.' };
    }

    var totalQty = cleanLines.reduce(function (s, l) { return s + l.qty; }, 0);
    var totalAmount = cleanLines.reduce(function (s, l) { return s + l.subtotal; }, 0);
    var avgPrice = totalQty > 0 ? Math.round(totalAmount / totalQty) : 0;
    var creditDaysVal = Number(meta.creditDays) || 0;
    var cycleDaysVal = Number(meta.reorderCycleDays) || 25;
    var todayStr = addDaysIso(0);
    var dueStr = creditDaysVal > 0 ? addDaysIso(creditDaysVal) : todayStr;
    var nextReorderStr = addDaysIso(cycleDaysVal);
    var sqlNow = (Admin.util && Admin.util.nowSQL)
      ? Admin.util.nowSQL()
      : new Date().toISOString().slice(0, 19).replace('T', ' ');
    var initialStatus = meta.status || 'pending';

    var createdOrderId = null;
    var syncedSupabase = false;
    var supabaseErrorMsg = null;
    var sb = window.supabaseClient;

    if (sb && typeof sb.from === 'function') {
      try {
        var userId = await ensureCrmCustomerProfile(
          target,
          meta.receiver || target.contactPerson || target.company,
          meta.phone || target.phone,
          meta.address || target.address
        );
        if (userId) target.supabaseUserId = userId;

        var skuMap = await resolveB2BSkuMap();

        var orderPayload = {
          user_id: userId,
          order_date: sqlNow,
          status: initialStatus,
          total_amount: totalAmount
        };

        var ordRes = await insertRowWithAutoId(sb, 'order', orderPayload, 'id, order_date, status');
        if (ordRes.error && Admin.me && Admin.me.id && userId !== Admin.me.id) {
          // Fallback sang user_id của Admin đang đăng nhập nếu user_id bị từ chối khóa ngoại
          orderPayload.user_id = Admin.me.id;
          ordRes = await insertRowWithAutoId(sb, 'order', orderPayload, 'id, order_date, status');
        }

        if (!ordRes.error && ordRes.data && ordRes.data.id) {
          createdOrderId = ordRes.data.id;
          syncedSupabase = true;

          var orderItemsPayload = cleanLines.map(function (ln) {
            return {
              order_id: createdOrderId,
              product_id: (skuMap.bySku && skuMap.bySku[ln.sku]) || skuMap.fallbackProductId || 1,
              quantity: ln.qty,
              unit_price: ln.unitPrice,
              subtotal: ln.subtotal
            };
          });

          var itemRes = await insertItemsWithAutoId(sb, 'order_item', orderItemsPayload);
          if (itemRes && itemRes.error) {
            console.warn('Lưu dòng hàng order_item warning:', itemRes.error);
            supabaseErrorMsg = 'Lưu bảng order_item: ' + itemRes.error.message;
          }
        } else if (ordRes && ordRes.error) {
          supabaseErrorMsg = ordRes.error.message || 'Lỗi ghi bảng order trên Supabase';
          console.warn('createLinkedB2BOrder order insert error:', ordRes.error);
        }
      } catch (err) {
        supabaseErrorMsg = err.message || String(err);
        console.warn('createLinkedB2BOrder Supabase error:', err);
      }
    }

    if (!createdOrderId) {
      createdOrderId = 'B2B-' + Date.now().toString().slice(-5);
    }

    var paymentStatText = creditDaysVal > 0
      ? ('Trong hạn công nợ (' + creditDaysVal + 'N)')
      : (initialStatus === 'paid' ? 'Đã thu COD' : 'COD - Chờ giao & thu tiền');

    var historyEntry = {
      orderId: createdOrderId,
      orderDate: todayStr,
      orderDateTime: sqlNow,
      status: initialStatus,
      qty: totalQty,
      unitPrice: avgPrice,
      totalAmount: totalAmount,
      items: cleanLines,
      creditDays: creditDaysVal,
      creditDueDate: dueStr,
      paymentStatus: paymentStatText,
      receiver: meta.receiver || target.contactPerson || target.company,
      phone: meta.phone || target.phone,
      address: meta.address || target.address,
      note: meta.note || '',
      _syncedToDb: syncedSupabase
    };

    target.status = 'Đã chốt đơn';
    target.expectedVolume = totalQty;
    target.orderItems = cleanLines.map(function (l) { return { sku: l.sku, qty: l.qty }; });
    target.lastOrderDate = todayStr;
    target.reorderCycleDays = cycleDaysVal;
    target.nextFollowUp = nextReorderStr;
    target.creditDueDate = dueStr;
    target.paymentStatus = paymentStatText;

    if (!Array.isArray(target.orderHistory)) target.orderHistory = [];
    target.orderHistory.unshift(historyEntry);

    // Liên kết trạng thái Báo giá nếu chốt đơn từ Báo giá
    if (Array.isArray(target.quoteHistory) && target.quoteHistory.length > 0) {
      var matchedQ = null;
      if (meta.fromQuoteId) {
        matchedQ = target.quoteHistory.find(function (q) { return q && q.quoteId === meta.fromQuoteId; });
      }
      if (!matchedQ) {
        matchedQ = target.quoteHistory[0];
      }
      if (matchedQ) {
        matchedQ.status = 'accepted';
        matchedQ.convertedOrderId = createdOrderId;
        historyEntry.fromQuoteId = matchedQ.quoteId;
      }
    }

    saveRecords(list);

    var prodSummary = cleanLines.map(function (l) {
      return l.sku + ' (' + l.qty.toLocaleString('vi-VN') + 'c x ' + l.unitPrice.toLocaleString('vi-VN') + 'đ)';
    }).join(' + ');

    addActivity(
      target.code,
      'Tạo Đơn hàng B2B #' + createdOrderId,
      'Đã lên đơn sỉ #' + createdOrderId + ' (' + cleanLines.length + ' mặt hàng): ' + prodSummary +
      ' — Tổng: ' + totalAmount.toLocaleString('vi-VN') + ' VNĐ (' + paymentStatText +
      ', Đáo hạn: ' + dueStr + '). Hẹn Re-order sau ' + cycleDaysVal + ' ngày (' + nextReorderStr + ').'
    );

    if (Admin.refreshBadges) Admin.refreshBadges();

    return {
      ok: true,
      orderId: createdOrderId,
      syncedSupabase: syncedSupabase,
      supabaseError: supabaseErrorMsg,
      record: target,
      historyEntry: historyEntry
    };
  }

  function syncOrderStatusToCrm(orderId, newStatus, updatedOrderData, isDeleted) {
    if (orderId == null) return null;
    var list = getRecords();
    var ordIdStr = String(orderId);
    var lookupObj = Object.assign({ id: orderId }, updatedOrderData || {});
    var match = findRecordByOrder(lookupObj, list);
    if (!match || !match.record) return null;

    var rec = match.record;
    if (!Array.isArray(rec.orderHistory)) rec.orderHistory = [];
    var histIdx = rec.orderHistory.findIndex(function (h) { return h && String(h.orderId) === ordIdStr; });
    var todayStr = addDaysIso(0);

    if (isDeleted) {
      if (histIdx !== -1) {
        rec.orderHistory.splice(histIdx, 1);
      }
      if (rec.orderHistory.length > 0) {
        var latest = rec.orderHistory[0];
        rec.lastOrderDate = latest.orderDate || rec.lastOrderDate;
        rec.paymentStatus = latest.paymentStatus || rec.paymentStatus;
      }
      saveRecords(list);
      addActivity(rec.code, 'Xóa Đơn hàng #' + ordIdStr, 'Đơn hàng #' + ordIdStr + ' đã bị xóa khỏi Phân hệ Đơn hàng (#/orders).');
      return rec;
    }

    var statusLabels = {
      pending: 'Chờ xử lý',
      paid: 'Đã thanh toán',
      shipped: 'Đã giao hàng',
      cancelled: 'Đã hủy'
    };
    var stLabel = statusLabels[newStatus] || newStatus || 'Cập nhật';

    if (histIdx === -1 && updatedOrderData) {
      // Đơn hàng mới được tạo trực tiếp từ #/orders cho khách hàng B2B này
      var newEntry = {
        orderId: orderId,
        orderDate: (updatedOrderData.order_date || todayStr).slice(0, 10),
        orderDateTime: updatedOrderData.order_date || todayStr,
        status: newStatus || 'pending',
        qty: Number(updatedOrderData.qty) || Number(rec.expectedVolume) || 0,
        unitPrice: Number(updatedOrderData.unitPrice) || 0,
        totalAmount: Number(updatedOrderData.total_amount) || 0,
        items: Array.isArray(updatedOrderData.items) ? updatedOrderData.items : [],
        creditDays: rec.policy && rec.policy.indexOf('30') !== -1 ? 30 : (rec.policy && rec.policy.indexOf('15') !== -1 ? 15 : 0),
        creditDueDate: rec.creditDueDate || todayStr,
        paymentStatus: newStatus === 'paid' ? ('Đã thu đủ (' + todayStr + ')') : 'Đồng bộ từ #/orders',
        _syncedToDb: true
      };
      rec.orderHistory.unshift(newEntry);
      histIdx = 0;
      rec.status = 'Đã chốt đơn';
      rec.lastOrderDate = newEntry.orderDate;
    }

    if (histIdx !== -1) {
      var item = rec.orderHistory[histIdx];
      if (newStatus) item.status = newStatus;
      if (updatedOrderData) {
        if (updatedOrderData.total_amount != null) item.totalAmount = Number(updatedOrderData.total_amount) || 0;
        if (updatedOrderData.qty != null && updatedOrderData.qty > 0) {
          item.qty = Number(updatedOrderData.qty);
          item.unitPrice = Math.round(item.totalAmount / item.qty);
        }
        if (Array.isArray(updatedOrderData.items) && updatedOrderData.items.length > 0) {
          item.items = updatedOrderData.items;
        }
        if (updatedOrderData.order_date) {
          item.orderDateTime = updatedOrderData.order_date;
          item.orderDate = String(updatedOrderData.order_date).slice(0, 10);
        }
      }

      if (newStatus === 'paid') {
        item.paymentStatus = 'Đã thu đủ (' + todayStr + ')';
        if (histIdx === 0) {
          rec.paymentStatus = 'Đã thu đủ công nợ (' + todayStr + ')';
        }
      } else if (newStatus === 'shipped') {
        var cDays = Number(item.creditDays) || 0;
        item.paymentStatus = cDays > 0
          ? ('Đã giao kho · Chờ thu CN (' + cDays + 'N)')
          : 'Đã giao kho · Chờ đối soát COD';
        if (histIdx === 0 && (!rec.paymentStatus || rec.paymentStatus.indexOf('Đã thu đủ') === -1)) {
          rec.paymentStatus = item.paymentStatus;
        }
      } else if (newStatus === 'cancelled') {
        item.paymentStatus = 'Đơn đã hủy';
        if (histIdx === 0) {
          rec.paymentStatus = 'Đơn gần nhất đã hủy (#' + ordIdStr + ')';
        }
      } else if (newStatus === 'pending') {
        var cd = Number(item.creditDays) || 0;
        item.paymentStatus = cd > 0 ? ('Trong hạn công nợ (' + cd + 'N)') : 'Chờ giao & thu COD';
        if (histIdx === 0) {
          rec.paymentStatus = item.paymentStatus;
        }
      }
    }

    saveRecords(list);
    addActivity(
      rec.code,
      'Đồng bộ Đơn hàng #' + ordIdStr,
      'Đơn hàng #' + ordIdStr + ' cập nhật trạng thái: "' + stLabel + '"' +
      (rec.orderHistory[histIdx] ? (' — Giá trị: ' + Number(rec.orderHistory[histIdx].totalAmount || 0).toLocaleString('vi-VN') + ' đ (' + (rec.orderHistory[histIdx].paymentStatus || '') + ').') : '.')
    );
    return rec;
  }

  async function syncOrdersFromSupabase() {
    var sb = window.supabaseClient;
    if (!sb || typeof sb.from !== 'function') return false;

    try {
      // 0. Đồng bộ cấu hình CRM B2B & Bảng giá từ bảng `settings` trên Supabase (nếu có)
      try {
        var { data: cloudSettings } = await sb
          .from('settings')
          .select('key, value')
          .in('key', [STORAGE_KEY_CRM, STORAGE_KEY_PRICING]);

        if (Array.isArray(cloudSettings) && cloudSettings.length > 0) {
          cloudSettings.forEach(function (row) {
            if (row.key === STORAGE_KEY_PRICING && row.value && !localStorage.getItem(STORAGE_KEY_PRICING)) {
              localStorage.setItem(STORAGE_KEY_PRICING, row.value);
            }
            if (row.key === STORAGE_KEY_CRM && row.value && !localStorage.getItem(STORAGE_KEY_CRM)) {
              localStorage.setItem(STORAGE_KEY_CRM, row.value);
            }
          });
        } else {
          // Nếu trên bảng settings chưa có bản ghi CRM B2B thì đẩy bản hiện tại lên
          scheduleCloudSync();
        }
      } catch (eCloud) {}

      var list = getRecords();
      var changed = false;

      // 1. Tự động đẩy các đơn B2B cục bộ (B2B-...) chưa có trên bảng `order` Supabase lên DB để cấp mã #orderId thật
      for (var ri = 0; ri < list.length; ri++) {
        var rItem = list[ri];
        if (!Array.isArray(rItem.orderHistory) || !rItem.orderHistory.length) continue;
        for (var hi = 0; hi < rItem.orderHistory.length; hi++) {
          var hEntry = rItem.orderHistory[hi];
          if (hEntry && String(hEntry.orderId || '').indexOf('B2B-') === 0 && !hEntry._syncedToDb) {
            try {
              var uId = await ensureCrmCustomerProfile(rItem);
              if (uId) rItem.supabaseUserId = uId;
              var skuMap = await resolveB2BSkuMap();
              var ordDt = hEntry.orderDateTime || ((hEntry.orderDate || addDaysIso(0)) + ' 09:00:00');
              var pushPayload = {
                user_id: uId || (Admin.me && Admin.me.id) || 1,
                order_date: ordDt,
                status: hEntry.status || 'pending',
                total_amount: Number(hEntry.totalAmount) || 0
              };

              var pushRes = await insertRowWithAutoId(sb, 'order', pushPayload, 'id');
              if (pushRes.error && Admin.me && Admin.me.id) {
                pushPayload.user_id = Admin.me.id;
                pushRes = await insertRowWithAutoId(sb, 'order', pushPayload, 'id');
              }

              if (!pushRes.error && pushRes.data && pushRes.data.id) {
                var pushedOrdId = pushRes.data.id;
                var pLines = Array.isArray(hEntry.items) && hEntry.items.length
                  ? hEntry.items
                  : [{ sku: 'PE-01', qty: Number(hEntry.qty) || 500, unitPrice: Number(hEntry.unitPrice) || 0 }];
                var dbItems = [];
                pLines.forEach(function (pl) {
                  var pid = (skuMap.bySku && skuMap.bySku[pl.sku]) || skuMap.fallbackProductId || 1;
                  var q = Number(pl.qty) || 0;
                  var up = Number(pl.unitPrice) || 0;
                  if (pid && q > 0) {
                    dbItems.push({
                      order_id: pushedOrdId,
                      product_id: pid,
                      quantity: q,
                      unit_price: up,
                      subtotal: q * up
                    });
                  }
                });
                if (dbItems.length > 0) {
                  await insertItemsWithAutoId(sb, 'order_item', dbItems);
                }
                hEntry.orderId = pushedOrdId;
                hEntry._syncedToDb = true;
                changed = true;
              }
            } catch (errPush) {
              console.warn('Auto-push local B2B order warning:', errPush);
            }
          }
        }
      }

      // 2. Kéo toàn bộ đơn hàng từ bảng `order` trên Supabase về đồng bộ với CRM B2B
      var { data: orders, error } = await sb
        .from('order')
        .select('id, user_id, order_date, status, total_amount, profiles(id, fullname, email, phone, address), order_item(quantity, unit_price, subtotal, product_id, product(name))')
        .order('id', { ascending: false });

      if (!error && Array.isArray(orders)) {
        orders.forEach(function (o) {
          var lookup = {
            id: o.id,
            user_id: o.user_id,
            fullname: o.profiles ? o.profiles.fullname : '',
            email: o.profiles ? o.profiles.email : ''
          };
          var match = findRecordByOrder(lookup, list);
          if (!match || !match.record) return;

          var rec = match.record;
          if (o.user_id && !rec.supabaseUserId) {
            rec.supabaseUserId = o.user_id;
            changed = true;
          }
          if (!Array.isArray(rec.orderHistory)) rec.orderHistory = [];

          var rawItems = Array.isArray(o.order_item) ? o.order_item : [];
          var totalUnits = rawItems.reduce(function (s, it) { return s + (Number(it.quantity) || 0); }, 0);
          var mappedItems = rawItems.map(function (it) {
            var pName = (it.product && it.product.name) ? it.product.name : ('Sản phẩm #' + it.product_id);
            var skuMatch = pName.match(/\[([A-Z]+-\d+)\]/);
            var skuCode = skuMatch ? skuMatch[1] : (pName.toLowerCase().indexOf('pe') !== -1 ? 'PE-01' : 'OPP-01');
            return {
              sku: skuCode,
              name: pName.replace(/^\[[A-Z]+-\d+\]\s*/, ''),
              qty: Number(it.quantity) || 0,
              unitPrice: Number(it.unit_price) || 0,
              subtotal: Number(it.subtotal) || 0
            };
          });

          var existing = rec.orderHistory.find(function (h) { return h && String(h.orderId) === String(o.id); });
          var ordDateIso = o.order_date ? String(o.order_date).slice(0, 10) : addDaysIso(0);

          if (existing) {
            existing._syncedToDb = true;
            if (existing.status !== o.status || Number(existing.totalAmount) !== Number(o.total_amount) || (totalUnits > 0 && Number(existing.qty) !== totalUnits)) {
              existing.status = o.status;
              existing.totalAmount = Number(o.total_amount) || 0;
              if (totalUnits > 0) {
                existing.qty = totalUnits;
                existing.unitPrice = Math.round(existing.totalAmount / totalUnits);
              }
              if (mappedItems.length > 0) existing.items = mappedItems;
              if (o.status === 'paid') {
                existing.paymentStatus = 'Đã thu đủ (' + ordDateIso + ')';
                if (rec.orderHistory[0] === existing) rec.paymentStatus = 'Đã thu đủ công nợ (' + ordDateIso + ')';
              } else if (o.status === 'cancelled') {
                existing.paymentStatus = 'Đơn đã hủy';
              } else if (o.status === 'shipped') {
                var cd = Number(existing.creditDays) || 0;
                existing.paymentStatus = cd > 0 ? ('Đã giao kho · Chờ thu CN (' + cd + 'N)') : 'Đã giao kho · Chờ thu COD';
              }
              changed = true;
            }
          } else {
            var cDays = rec.policy && rec.policy.indexOf('30') !== -1 ? 30 : (rec.policy && rec.policy.indexOf('15') !== -1 ? 15 : 0);
            var payStat = o.status === 'paid'
              ? ('Đã thu đủ (' + ordDateIso + ')')
              : (o.status === 'cancelled' ? 'Đơn đã hủy' : (cDays > 0 ? ('Trong hạn công nợ (' + cDays + 'N)') : 'COD - Chờ thu'));
            rec.orderHistory.push({
              orderId: o.id,
              orderDate: ordDateIso,
              orderDateTime: o.order_date || ordDateIso,
              status: o.status || 'pending',
              qty: totalUnits || Number(rec.expectedVolume) || 0,
              unitPrice: totalUnits > 0 ? Math.round((Number(o.total_amount) || 0) / totalUnits) : 0,
              totalAmount: Number(o.total_amount) || 0,
              items: mappedItems,
              creditDays: cDays,
              creditDueDate: ordDateIso,
              paymentStatus: payStat,
              _syncedToDb: true
            });
            rec.orderHistory.sort(function (a, b) {
              return String(b.orderDateTime || b.orderDate || '').localeCompare(String(a.orderDateTime || a.orderDate || ''));
            });
            if (rec.status !== 'Đã chốt đơn' && o.status !== 'cancelled') {
              rec.status = 'Đã chốt đơn';
            }
            if (rec.orderHistory[0] && rec.orderHistory[0].orderDate) {
              rec.lastOrderDate = rec.orderHistory[0].orderDate;
            }
            changed = true;
          }
        });
      }

      if (changed) {
        saveRecords(list);
      }
      return changed;
    } catch (e) {
      console.warn('syncOrdersFromSupabase warning:', e);
      return false;
    }
  }

  function saveCustomerQuote(recCode, quoteOpts) {
    var list = getRecords();
    var target = list.find(function (r) { return r && r.code === recCode; });
    if (!target) return null;

    var opts = quoteOpts || {};
    var rawItems = Array.isArray(opts.items) && opts.items.length
      ? opts.items
      : getDefaultOrderItemsForRecord(target);

    var multiCalc = calculateMultiProductOrder(rawItems, { policy: target.policy });
    var vatPct = opts.vatPct !== undefined ? Number(opts.vatPct) : 8;
    var validDays = Number(opts.validDays) || 15;
    var validText = opts.validText || (validDays + ' ngày');
    var todayStr = addDaysIso(0);
    var nowIso = new Date().toISOString().slice(0, 16).replace('T', ' ');
    var subTotal = multiCalc.totalRevenue || 0;
    var vatAmount = Math.round(subTotal * (vatPct / 100));
    var grandTotal = subTotal + vatAmount;
    var salesRepObj = getSalesRepInfo(target.salesRep);

    if (!Array.isArray(target.quoteHistory)) target.quoteHistory = [];

    var mappedItems = multiCalc.lines.map(function (ln) {
      return {
        sku: ln.sku,
        name: ln.name,
        qty: ln.qty,
        listPrice: ln.listPrice,
        unitPrice: ln.unitPrice,
        subtotal: ln.lineRevenue,
        netProfit: ln.lineNetProfit
      };
    });

    // Tránh lưu trùng lặp nếu cùng ngày, cùng giỏ hàng & VAT (trừ khi forceNew = true)
    var latestQ = target.quoteHistory[0];
    if (!opts.forceNew && latestQ && latestQ.quoteDate === todayStr && Number(latestQ.subTotal) === subTotal && Number(latestQ.vatPct) === vatPct && Number(latestQ.totalVolume) === multiCalc.totalVolume) {
      latestQ.quoteDateTime = nowIso;
      latestQ.validDays = validDays;
      latestQ.validUntil = addDaysIso(validDays);
      latestQ.validText = validText;
      latestQ.items = mappedItems;
      if (opts.channel && latestQ.channel && latestQ.channel.indexOf(opts.channel) === -1) {
        latestQ.channel = latestQ.channel + ' + ' + opts.channel;
      } else if (opts.channel) {
        latestQ.channel = opts.channel;
      }
      if (opts.note) latestQ.note = opts.note;
      if (opts.status) latestQ.status = opts.status;
      saveRecords(list);
      return latestQ;
    }

    var verNum = target.quoteHistory.length + 1;
    var quoteId = opts.quoteId || ('BG-' + target.code + '-' + todayStr.replace(/-/g, '') + '-' + String(verNum).padStart(2, '0'));

    var newQuote = {
      quoteId: quoteId,
      version: verNum,
      quoteDate: todayStr,
      quoteDateTime: nowIso,
      validDays: validDays,
      validUntil: addDaysIso(validDays),
      validText: validText,
      vatPct: vatPct,
      tierCode: multiCalc.tierCode,
      tierLabel: multiCalc.tierLabel,
      discountPct: multiCalc.discountPct,
      creditDays: multiCalc.creditDays,
      policy: target.policy || 'Chính sách sỉ chuẩn',
      totalVolume: multiCalc.totalVolume,
      subTotal: subTotal,
      vatAmount: vatAmount,
      grandTotal: grandTotal,
      totalSavings: multiCalc.totalSavings || 0,
      netProfit: multiCalc.totalNetProfit || 0,
      netMarginPct: multiCalc.blendedMarginPct || 0,
      items: mappedItems,
      status: opts.status || 'sent', // sent | negotiating | accepted | expired
      channel: opts.channel || 'Phiếu Báo Giá B2B',
      salesRep: salesRepObj ? salesRepObj.name : (target.salesRep || 'B2B Team'),
      note: opts.note || ('Báo giá sỉ ' + multiCalc.tierLabel + ' (' + multiCalc.lines.length + ' mặt hàng, ' + multiCalc.totalVolume.toLocaleString('vi-VN') + ' cuộn)')
    };

    target.quoteHistory.unshift(newQuote);

    // Đồng bộ giỏ hàng hiện tại của khách hàng theo bản báo giá mới nhất
    target.orderItems = mappedItems.map(function (it) { return { sku: it.sku, qty: it.qty }; });
    target.expectedVolume = multiCalc.totalVolume;

    saveRecords(list);

    var itemBrief = mappedItems.map(function (it) {
      return it.sku + ' (' + it.qty.toLocaleString('vi-VN') + 'c x ' + it.unitPrice.toLocaleString('vi-VN') + 'đ)';
    }).join(' + ');

    addActivity(
      target.code,
      'Lưu Báo giá #' + quoteId,
      'Đã lưu lịch sử Báo giá ' + quoteId + ' [' + newQuote.channel + ']: ' + itemBrief +
      ' — Tổng sau VAT (' + vatPct + '%): ' + grandTotal.toLocaleString('vi-VN') + ' đ (Biên LN ròng: ' + newQuote.netMarginPct + '%).'
    );

    return newQuote;
  }

  function updateCustomerQuoteStatus(recCode, quoteId, newStatus, extraData) {
    var list = getRecords();
    var target = list.find(function (r) { return r && r.code === recCode; });
    if (!target || !Array.isArray(target.quoteHistory)) return null;

    var q = target.quoteHistory.find(function (item) { return item && item.quoteId === quoteId; });
    if (!q) return null;

    if (newStatus) q.status = newStatus;
    if (extraData && typeof extraData === 'object') {
      Object.keys(extraData).forEach(function (k) {
        q[k] = extraData[k];
      });
    }

    var statusMap = {
      sent: 'Đã gửi báo giá',
      negotiating: 'Đang thương lượng giá',
      accepted: 'Khách đồng ý / Đã chốt',
      expired: 'Hết hiệu lực / Từ chối'
    };

    saveRecords(list);
    addActivity(
      target.code,
      'Cập nhật Báo giá #' + quoteId,
      'Báo giá ' + quoteId + ' chuyển trạng thái: "' + (statusMap[newStatus] || newStatus) + '"' + (q.note ? (' — Ghi chú: ' + q.note) : '')
    );
    return q;
  }

  function deleteCustomerQuote(recCode, quoteId) {
    var list = getRecords();
    var target = list.find(function (r) { return r && r.code === recCode; });
    if (!target || !Array.isArray(target.quoteHistory)) return false;

    var idx = target.quoteHistory.findIndex(function (item) { return item && item.quoteId === quoteId; });
    if (idx === -1) return false;

    target.quoteHistory.splice(idx, 1);
    saveRecords(list);
    addActivity(target.code, 'Xóa Báo giá #' + quoteId, 'Đã xóa bản lưu báo giá ' + quoteId + ' khỏi lịch sử báo giá.');
    return true;
  }

  Admin.b2b = {
    PIPELINE_STAGES: PIPELINE_STAGES,
    STAGE_META: STAGE_META,
    LOST_REASONS: LOST_REASONS,
    SAMPLE_RESULTS: SAMPLE_RESULTS,
    REGIONS: REGIONS,
    INDUSTRIES: INDUSTRIES,
    SALES_REPS: SALES_REPS,
    WEEKLY_SCHEDULE: WEEKLY_SCHEDULE,
    SAMPLE_KIT_SPECS: SAMPLE_KIT_SPECS,
    TELESALE_SCRIPTS: TELESALE_SCRIPTS,
    getRecords: getRecords,
    saveRecords: saveRecords,
    resetDefaultRecords: resetDefaultRecords,
    exportBackupPayload: exportBackupPayload,
    importBackupPayload: importBackupPayload,
    getSalesRepInfo: getSalesRepInfo,
    addActivity: addActivity,
    getPricingConfig: getPricingConfig,
    savePricingConfig: savePricingConfig,
    getTierInfo: getTierInfo,
    getRecommendedTruckSchedule: getRecommendedTruckSchedule,
    auditRecord: auditRecord,
    addDaysIso: addDaysIso,
    getDefaultOrderItemsForRecord: getDefaultOrderItemsForRecord,
    calculateMultiProductOrder: calculateMultiProductOrder,
    estimateDealFinancials: estimateDealFinancials,
    evaluateSlaStatus: evaluateSlaStatus,
    computeRegionalStats: computeRegionalStats,
    computeIndustryStats: computeIndustryStats,
    computePipelineStats: computePipelineStats,
    computeLostReasonStats: computeLostReasonStats,
    computeSalesRepStats: computeSalesRepStats,
    computeQuantitativeMetrics: computeQuantitativeMetrics,
    computeTierDistribution: computeTierDistribution,
    getKeyAccounts: getKeyAccounts,
    findRecordByOrder: findRecordByOrder,
    ensureCrmCustomerProfile: ensureCrmCustomerProfile,
    resolveB2BSkuMap: resolveB2BSkuMap,
    createLinkedB2BOrder: createLinkedB2BOrder,
    syncOrderStatusToCrm: syncOrderStatusToCrm,
    syncOrdersFromSupabase: syncOrdersFromSupabase,
    saveCustomerQuote: saveCustomerQuote,
    updateCustomerQuoteStatus: updateCustomerQuoteStatus,
    deleteCustomerQuote: deleteCustomerQuote
  };

})(window.Admin);

