"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useZhaoXiSession } from "@zhaoxi/auth";
import { apiLocale, localizeOrganizationName, useZhaoXiAppLocale } from "@zhaoxi/i18n";
import { useRouter, useSearchParams } from "next/navigation";
import { readZhaoXiCart, useZhaoXiCart } from "@zhaoxi/cart";
import { paymentMethodLabel, type PaymentCapabilities, type PaymentMethod } from "@zhaoxi/payment";
import { invalidateCache } from "../_lib/client-cache";
import LocationPicker from "./LocationPicker";
import {CustomerServiceIcon} from "./CustomerServiceIcon";
import {GrabLogo, XanhSMLogo, type DeliveryProviderId} from "./DeliveryCourierLogos";
import styles from "../request.module.css";
import { CustomerIcon } from "./CustomerIcon";
import { Art3D } from "@zhaoxi/ui/art3d";

type Point = { latitude: number; longitude: number };
type SavedAddress={id:string;label:string;recipientName?:string|null;recipientPhone?:string|null;addressText:string;latitude?:number|null;longitude?:number|null;isDefault:boolean};
type Service = {
  id: string;
  code: string;
  moduleCode: string;
  name?: string;
  summary?: string;
  priceFrom?: string | null;
  currency?: string;
  organization?: { id?:string; code?: string; name?: string; address?: string; metadata?: Record<string, unknown> };
  metadata?: Record<string, unknown>;
};

const copy = {
  "zh-CN": { back:"返回", title:"确认服务订单", name:"姓名", phone:"收货电话", address:"收货地址", date:"期望日期", time:"期望时间", quantity:"数量", detail:"需求说明", note:"补充备注", submit:"确认订单", sending:"正在提交…", required:"请完整填写姓名、电话、地址和配送位置", privacy:"您的联系方式仅用于本次服务沟通。", itemPrice:"商品金额", delivery:"配送费", distance:"配送距离", total:"应付总额", payment:"货到付款", paymentMethodTitle:"支付方式", paymentSummaryTitle:"费用明细", calculate:"正在计算配送费…", locationRequired:"请选择配送位置", priceUnavailable:"价格待商家确认", scheduleHint:"如不选择日期和时间，订单将立即发送给商家处理。", cartLocked:"数量已按购物车锁定", savedAddresses:"已保存地址", useAddress:"使用", deliveryGross:"配送费原价", subsidy:"商家配送补贴", deliveryPay:"实际配送费", subsidyTime:"补贴时段", routeGoogle:"Google 路线", routeFallback:"备用距离", restaurantPaused:"餐厅暂停接单", restaurantClosed:"餐厅当前已打烊", restaurantBusy:"餐厅厨房订单已满", restaurantHours:"今日营业时间", itemOriginal:"商品原价", itemDiscount:"菜品优惠", scheduledOff:"该菜品当前不在售卖时段", coupon:"Mã ưu đãi / Coupon", couponCode:"输入优惠码", applyCoupon:"使用", removeCoupon:"取消", coupons:"可用优惠券", couponDiscount:"优惠券优惠", couponInvalid:"优惠券不可用", couponMin:"最低订单", couponExpired:"优惠券已过期", couponLimit:"优惠券使用次数已达上限", platformPaused:"平台暂时停止该餐厅接单", courierTitle:"第三方配送服务", courierXanhSM:"Xanh SM (纯电车)", courierGrab:"Grab (GrabExpress)", courierPayNote:"配送费由顾客在收餐时按实际运费直接付给骑手（依 Xanh SM / Grab 实时计价）。餐品准备好后商家协助为您代叫配送。", courierSelfPay:"顾客自付给骑手 (Xanh SM / Grab)", courierSubXanhSM:"纯电车环保舒适", courierSubGrab:"快速专送", courierTag:"顾客自付运费" },
  "zh-TW": { back:"返回", title:"確認服務訂單", name:"姓名", phone:"收貨電話", address:"收貨地址", date:"期望日期", time:"期望時間", quantity:"數量", detail:"需求說明", note:"補充備註", submit:"確認訂單", sending:"正在提交…", required:"請完整填寫姓名、電話、地址和配送位置", privacy:"您的聯絡方式僅用於本次服務溝通。", itemPrice:"商品金額", delivery:"配送費", distance:"配送距離", total:"應付總額", payment:"貨到付款", paymentMethodTitle:"付款方式", paymentSummaryTitle:"費用明細", calculate:"正在計算配送費…", locationRequired:"請選擇配送位置", priceUnavailable:"價格由商家確認", scheduleHint:"若不選擇日期與時間，訂單會立即送交商家處理。", cartLocked:"數量已依購物車鎖定", savedAddresses:"已儲存地址", useAddress:"使用", deliveryGross:"配送費原價", subsidy:"商家配送補貼", deliveryPay:"實際配送費", subsidyTime:"補貼時段", routeGoogle:"Google 路線", routeFallback:"備援距離", restaurantPaused:"餐廳暫停接單", restaurantClosed:"餐廳目前已打烊", restaurantBusy:"餐廳廚房訂單已滿", restaurantHours:"今日營業時間", itemOriginal:"商品原價", itemDiscount:"餐點優惠", scheduledOff:"該餐點目前不在販售時段", coupon:"Mã ưu đãi / Coupon", couponCode:"輸入優惠碼", applyCoupon:"使用", removeCoupon:"取消", coupons:"可用優惠券", couponDiscount:"優惠券優惠", couponInvalid:"優惠券不可用", couponMin:"最低訂單", couponExpired:"優惠券已過期", couponLimit:"優惠券使用次數已達上限", platformPaused:"平台暫時停止該餐廳接單", courierTitle:"第三方配送服務", courierXanhSM:"Xanh SM (純電車)", courierGrab:"Grab (GrabExpress)", courierPayNote:"配送費由顧客在收餐時按實際運費直接付給外送員（依 Xanh SM / Grab 即時計費）。餐點準備好後商家協助為您代叫配送。", courierSelfPay:"顧客自付給外送員 (Xanh SM / Grab)", courierSubXanhSM:"純電車環保舒適", courierSubGrab:"快速專送", courierTag:"顧客自付運費" },
  "vi-VN": { back:"Quay lại", title:"Xác nhận đơn dịch vụ", name:"Họ và tên", phone:"Số điện thoại người nhận", address:"Địa chỉ nhận hàng", date:"Ngày mong muốn", time:"Giờ mong muốn", quantity:"Số lượng", detail:"Nội dung yêu cầu", note:"Ghi chú bổ sung", submit:"Xác nhận đặt đơn", sending:"Đang gửi…", required:"Vui lòng nhập đầy đủ họ tên, số điện thoại, địa chỉ và vị trí nhận hàng", privacy:"Thông tin liên hệ chỉ dùng để xử lý đơn này.", itemPrice:"Tiền hàng", delivery:"Phí giao hàng", distance:"Quãng đường", total:"Tổng thanh toán", payment:"Thanh toán khi nhận hàng", paymentMethodTitle:"Phương thức thanh toán", paymentSummaryTitle:"Chi tiết thanh toán", calculate:"Đang tính phí giao hàng…", locationRequired:"Vui lòng chọn vị trí nhận hàng", priceUnavailable:"Giá sẽ được đối tác xác nhận", scheduleHint:"Nếu không chọn ngày và giờ, đơn hàng được hiểu là đặt ngay và chuyển ngay cho đối tác.", cartLocked:"Đã khóa theo giỏ hàng", savedAddresses:"Địa chỉ đã lưu", useAddress:"Dùng", deliveryGross:"Phí giao hàng gốc", subsidy:"Nhà hàng trợ giá", deliveryPay:"Phí giao hàng thực trả", subsidyTime:"Khung giờ trợ giá", routeGoogle:"Khoảng cách Google Maps", routeFallback:"Khoảng cách dự phòng", restaurantPaused:"Nhà hàng đang tạm ngưng nhận đơn", restaurantClosed:"Nhà hàng hiện đã đóng cửa", restaurantBusy:"Bếp nhà hàng đang đạt giới hạn đơn", restaurantHours:"Giờ hoạt động hôm nay", itemOriginal:"Giá món gốc", itemDiscount:"Ưu đãi món", scheduledOff:"Món hiện chưa trong khung giờ mở bán", coupon:"Mã ưu đãi / Coupon", couponCode:"Nhập mã ưu đãi", applyCoupon:"Áp dụng", removeCoupon:"Bỏ mã", coupons:"Mã ưu đãi khả dụng", couponDiscount:"Giảm bằng coupon", couponInvalid:"Coupon không khả dụng", couponMin:"Đơn tối thiểu", couponExpired:"Coupon đã hết hạn", couponLimit:"Coupon đã hết lượt sử dụng", platformPaused:"Platform đang tạm dừng nhận đơn của nhà hàng", courierTitle:"Đơn vị giao hàng (Bên thứ 3)", courierXanhSM:"Xanh SM (Xe điện VinFast)", courierGrab:"Grab (GrabExpress)", courierPayNote:"Cước phí giao hàng do khách tự thanh toán trực tiếp cho tài xế khi nhận món (theo giá cước thực tế trên ứng dụng Xanh SM / Grab). Quán sẽ hỗ trợ book xe giúp bạn ngay khi làm xong món.", courierSelfPay:"Khách tự trả cho tài xế (Xanh SM / Grab)", courierSubXanhSM:"Xe điện êm ái, thân thiện", courierSubGrab:"Giao nhanh GrabExpress", courierTag:"Khách tự trả tài xế" },
  "en-US": { back:"Back", title:"Confirm service order", name:"Full name", phone:"Recipient phone", address:"Delivery address", date:"Preferred date", time:"Preferred time", quantity:"Quantity", detail:"Request details", note:"Additional notes", submit:"Confirm order", sending:"Submitting…", required:"Enter name, phone, address and delivery location", privacy:"Contact information is used only to fulfil this order.", itemPrice:"Items", delivery:"Delivery fee", distance:"Delivery distance", total:"Total", payment:"Cash on delivery", paymentMethodTitle:"Payment method", paymentSummaryTitle:"Payment details", calculate:"Calculating delivery fee…", locationRequired:"Choose a delivery location", priceUnavailable:"Price will be confirmed by the partner", scheduleHint:"Leave date and time blank to send the order immediately.", cartLocked:"Locked from cart", savedAddresses:"Saved addresses", useAddress:"Use", deliveryGross:"Gross delivery fee", subsidy:"Restaurant subsidy", deliveryPay:"Delivery fee you pay", subsidyTime:"Subsidy window", routeGoogle:"Google Maps route", routeFallback:"Fallback distance", restaurantPaused:"Restaurant is temporarily pausing orders", restaurantClosed:"Restaurant is currently closed", restaurantBusy:"Restaurant kitchen is at order capacity", restaurantHours:"Today’s business hours", itemOriginal:"Original item price", itemDiscount:"Food promotion", scheduledOff:"This item is not currently in its sale window", coupon:"Coupon & Promo", couponCode:"Enter promo code", applyCoupon:"Apply", removeCoupon:"Remove", coupons:"Available coupons", couponDiscount:"Coupon discount", couponInvalid:"Coupon unavailable", couponMin:"Minimum order", couponExpired:"Coupon expired", couponLimit:"Coupon usage limit reached", platformPaused:"Platform has temporarily paused this restaurant", courierTitle:"3rd-Party Delivery Service", courierXanhSM:"Xanh SM (VinFast EV)", courierGrab:"Grab (GrabExpress)", courierPayNote:"Delivery fee is paid directly by the customer to the courier upon delivery (based on actual Xanh SM / Grab rates). The store will book the ride for you once your food is ready.", courierSelfPay:"Paid directly to driver (Xanh SM / Grab)", courierSubXanhSM:"Eco-friendly EV fleet", courierSubGrab:"Fast courier delivery", courierTag:"Direct pay to driver" },
  "ko-KR": { back:"뒤로", title:"서비스 주문 확인", name:"이름", phone:"받는 분 전화번호", address:"배달 주소", date:"희망 날짜", time:"희망 시간", quantity:"수량", detail:"요청 내용", note:"추가 요청사항", submit:"주문하기", sending:"보내는 중…", required:"이름, 전화번호, 주소, 배달 위치를 모두 입력해 주세요", privacy:"연락처 정보는 이 주문 처리에만 사용돼요.", itemPrice:"상품 금액", delivery:"배달비", distance:"배달 거리", total:"총 결제 금액", payment:"만나서 결제", paymentMethodTitle:"결제 수단", paymentSummaryTitle:"결제 상세", calculate:"배달비 계산 중…", locationRequired:"배달 위치를 선택해 주세요", priceUnavailable:"가격은 파트너가 확정해요", scheduleHint:"날짜와 시간을 비워 두면 주문이 바로 전달돼요.", cartLocked:"장바구니에서 고정됨", savedAddresses:"저장된 주소", useAddress:"사용", deliveryGross:"기본 배달비", subsidy:"음식점 배달비 지원", deliveryPay:"내가 내는 배달비", subsidyTime:"지원 적용 시간", routeGoogle:"Google 지도 경로", routeFallback:"대체 거리 계산", restaurantPaused:"음식점이 주문 접수를 잠시 중단했어요", restaurantClosed:"음식점이 현재 영업을 종료했어요", restaurantBusy:"음식점 주방이 바빠요", restaurantHours:"오늘 영업시간", itemOriginal:"메뉴 정가", itemDiscount:"메뉴 할인", scheduledOff:"이 메뉴는 지금 판매 시간이 아니에요", coupon:"쿠폰 및 프로모션", couponCode:"쿠폰 코드 입력", applyCoupon:"적용", removeCoupon:"해제", coupons:"사용 가능한 쿠폰", couponDiscount:"쿠폰 할인", couponInvalid:"사용할 수 없는 쿠폰이에요", couponMin:"최소 주문", couponExpired:"만료된 쿠폰이에요", couponLimit:"쿠폰 사용 한도를 초과했어요", platformPaused:"플랫폼이 이 음식점의 주문 접수를 일시 중단했어요", courierTitle:"외부 배달 서비스", courierXanhSM:"Xanh SM (VinFast 전기차)", courierGrab:"Grab (GrabExpress)", courierPayNote:"배달비는 배달 완료 시 고객이 기사님에게 직접 결제해요 (Xanh SM / Grab 실제 요금 기준). 음식이 준비되면 매장에서 대신 기사를 호출해요.", courierSelfPay:"기사님에게 직접 결제 (Xanh SM / Grab)", courierSubXanhSM:"조용한 전기차 배달", courierSubGrab:"넓은 커버리지, 빠른 배달", courierTag:"기사님에게 직접 결제" },
} as const;

const fallbackOrigins: Record<string, Point> = {
  "ZX-FOOD-001": { latitude: 16.054407, longitude: 108.202164 },
  "ZX-LIFE-001": { latitude: 16.06778, longitude: 108.22083 },
  "ZX-TRAVEL-001": { latitude: 16.07101, longitude: 108.23031 },
  "ZX-HOME-001": { latitude: 16.04792, longitude: 108.24365 },
};

function numberFrom(value: unknown) { const number = Number(value); return Number.isFinite(number) ? number : undefined; }
function formatMoney(value: number, currency = "VND") { return `${Math.round(value).toLocaleString("vi-VN")} ${currency}`; }
type CouponEvaluation={valid:boolean;code:string;reason:string|null;couponId:string|null;title:string;discountType:"percent"|"fixed"|null;discountValue:number;discountAmount:number;itemSubtotalBeforeCoupon:number;itemSubtotalAfterCoupon:number};
type AvailableCoupon={id:string;code:string;title:string;discountType:"percent"|"fixed";discountValue:number;maxDiscountAmount:number|null;minOrderAmount:number;totalUsageLimit:number|null;perCustomerLimit:number;usedCount:number;eligible:boolean;remainingForCustomer:number};
type FoodPrice={scheduledAvailable:boolean;promoActive:boolean;promotionType:string;promotionLabel:string;baseUnitPrice:number;effectiveUnitPrice:number;quantity:number;baseSubtotal:number;discount:number;finalSubtotal:number};
type RestaurantStatus={open:boolean;code:"open"|"platform_paused"|"manual_paused"|"closed_hours"|"at_capacity";businessHoursToday?:{enabled:boolean;open:string;close:string};pauseReason?:string};
type DeliveryQuote={
 eligible:boolean;distanceKm:number|null;fee:number|null;grossFee:number|null;distanceFee?:number|null;subsidy:number;
 customerDeliveryFee:number|null;currency:string;etaMinutes:number|null;routeDurationMinutes:number|null;
 zoneKm:number;subsidyActive:boolean;subsidyWindow?:{start:string;end:string}|null;
 weather?:{source:"open_meteo"|"unavailable";precipitationMm:number;weatherCode:number|null;rainLevel:"none"|"light"|"moderate"|"heavy";surcharge:number};
 distanceProvider?:"google_routes"|"geo_fallback"|null;fulfillmentMode?:"external_manual";reason:string;
};

const rainCopy={
  "zh-CN":{light:"小雨附加费",moderate:"中雨附加费",heavy:"大雨/雷暴附加费"},
  "zh-TW":{light:"小雨附加費",moderate:"中雨附加費",heavy:"大雨／雷暴附加費"},
  "vi-VN":{light:"Phụ phí mưa nhỏ",moderate:"Phụ phí mưa vừa",heavy:"Phụ phí mưa to/dông"},
  "en-US":{light:"Light rain surcharge",moderate:"Moderate rain surcharge",heavy:"Heavy rain surcharge"},
  "ko-KR":{light:"약한 비 할증",moderate:"보통 비 할증",heavy:"강한 비 할증"},
} as const;

const weatherFairCopy={
  "zh-CN":"天气 (Open-Meteo): 晴好 (无雨天附加费)",
  "zh-TW":"天氣 (Open-Meteo): 晴好 (無雨天附加費)",
  "vi-VN":"Thời tiết (Open-Meteo): Nắng ráo (0đ phụ phí)",
  "en-US":"Weather (Open-Meteo): Fair (0đ surcharge)",
  "ko-KR":"날씨 (Open-Meteo): 맑음 (할증 0đ)",
} as const;

const transferLabel: Record<string, string> = { "vi-VN": "Chuyển khoản (quét QR)", "en-US": "Bank transfer (QR)", "zh-CN": "银行转账（扫码）", "zh-TW": "銀行轉帳（掃碼）", "ko-KR": "계좌이체 (QR)" };

export default function ServiceRequestForm({ serviceId }: { serviceId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const cartOrg = searchParams.get("cartOrg");
  const session = useZhaoXiSession();
  const { clearOrganization } = useZhaoXiCart();
  const { locale } = useZhaoXiAppLocale();
  const [service, setService] = useState<Service | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [error, setError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash_on_delivery");
  const [bankTransferConfirmed, setBankTransferConfirmed] = useState(false);
  const [paymentCapabilities, setPaymentCapabilities] = useState<PaymentCapabilities>({cashOnDelivery:true,bankTransfer:false,wechatPay:false,wechatPayMode:"configuration_required",wechatPayCurrency:"CNY"});
  const [point, setPoint] = useState<Point | null>(null);
  const [savedAddresses,setSavedAddresses]=useState<SavedAddress[]>([]);
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [deliveryQuote,setDeliveryQuote]=useState<DeliveryQuote|null>(null);
  const [restaurantStatus,setRestaurantStatus]=useState<RestaurantStatus|null>(null);
  const [foodPricing,setFoodPricing]=useState<Record<string,FoodPrice>>({});
  const [couponCode,setCouponCode]=useState("");
  const [couponEvaluation,setCouponEvaluation]=useState<CouponEvaluation|null>(null);
  const [availableCoupons,setAvailableCoupons]=useState<AvailableCoupon[]>([]);
  const [deliveryProvider, setDeliveryProvider] = useState<DeliveryProviderId>("green_sm");
function getDefaultSchedule() {
  const target = new Date(Date.now() + 15 * 60 * 1000);
  const year = target.getFullYear();
  const month = String(target.getMonth() + 1).padStart(2, "0");
  const day = String(target.getDate()).padStart(2, "0");
  const hours = String(target.getHours()).padStart(2, "0");
  const minutes = String(target.getMinutes()).padStart(2, "0");
  return { date: `${year}-${month}-${day}`, time: `${hours}:${minutes}` };
}

  const [couponBusy,setCouponBusy]=useState(false);
  const defaultSchedule = useMemo(() => getDefaultSchedule(), []);
  const [form, setForm] = useState({ name:"", phone:"", address:"", date:defaultSchedule.date, time:defaultSchedule.time, quantity:"1", description:"" });
  const cartItems = useMemo(() => cartOrg ? readZhaoXiCart().filter(item => String(item.organizationId || "unknown") === cartOrg) : [], [cartOrg, serviceId]);
  const t = copy[locale];
  const bankTransferCopy = ({
    "vi-VN": { title: "Chuyển khoản cho quán", instruction: "Quét QR để chuyển khoản. Chuyển xong hãy bấm nút bên dưới để mở khóa đặt đơn.", confirm: "Tôi đã chuyển khoản", confirmed: "Đã xác nhận chuyển khoản", required: "Hãy xác nhận đã chuyển khoản trước khi đặt đơn." },
    "en-US": { title: "Transfer to the store", instruction: "Scan the QR to transfer, then confirm below to unlock order placement.", confirm: "I have transferred", confirmed: "Transfer confirmed", required: "Confirm your transfer before placing the order." },
    "ko-KR": { title: "매장 계좌로 이체", instruction: "QR을 스캔해 이체한 뒤 아래에서 확인을 누르면 주문할 수 있어요.", confirm: "이체 완료했어요", confirmed: "이체 확인됨", required: "주문 전에 이체 완료를 확인해 주세요." },
    "zh-CN": { title: "向商家转账", instruction: "请扫码转账，完成后点击下方按钮以解锁下单。", confirm: "我已转账", confirmed: "已确认转账", required: "请先确认已转账，再提交订单。" },
    "zh-TW": { title: "向商家轉帳", instruction: "請掃碼轉帳，完成後點擊下方按鈕以解鎖下單。", confirm: "我已轉帳", confirmed: "已確認轉帳", required: "請先確認已轉帳，再提交訂單。" },
  } as const)[locale];
  const deliveryModeCopy = ({
    "vi-VN": { tag:"Phí tính theo hệ thống", note:"Phí giao hàng được tính theo chính sách ZhaoXi. Quán sẽ gọi Xanh SM hoặc Grab khi món sẵn sàng." },
    "en-US": { tag:"System-calculated fee", note:"Delivery is calculated from the ZhaoXi policy. The store will book Xanh SM or Grab once the food is ready." },
    "ko-KR": { tag:"시스템 계산 요금", note:"배달비는 ZhaoXi 정책에 따라 계산돼요. 음식이 준비되면 매장에서 Xanh SM 또는 Grab을 호출해요." },
    "zh-CN": { tag:"系统计费", note:"配送费按赵喜配送政策计算。餐点准备好后，商家将呼叫 Xanh SM 或 Grab。" },
    "zh-TW": { tag:"系統計費", note:"配送費依趙喜配送政策計算。餐點準備好後，商家將呼叫 Xanh SM 或 Grab。" },
  } as const)[locale];
  const weatherLineCopy = ({
    "vi-VN":"Phụ phí thời tiết (Open‑Meteo)", "en-US":"Weather surcharge (Open‑Meteo)", "ko-KR":"날씨 할증 (Open‑Meteo)",
    "zh-CN":"天气附加费（Open‑Meteo）", "zh-TW":"天氣附加費（Open‑Meteo）",
  } as const)[locale];
  const weather = deliveryQuote?.weather;
  const weatherStatus = weather?.source === "open_meteo"
    ? weather.rainLevel === "none"
      ? weatherFairCopy[locale]
      : `${rainCopy[locale][weather.rainLevel]}${weather.precipitationMm > 0 ? ` · ${weather.precipitationMm.toFixed(1)} mm` : ""}`
    : ({"vi-VN":"Thời tiết: chưa có dữ liệu phụ phí", "en-US":"Weather: surcharge data unavailable", "ko-KR":"날씨: 할증 정보를 가져올 수 없어요", "zh-CN":"天气：暂无法取得附加费数据", "zh-TW":"天氣：暫無附加費資料"} as const)[locale];


  useEffect(() => {
    const sched = getDefaultSchedule();
    setForm(current => ({
      ...current,
      date: current.date || sched.date,
      time: current.time || sched.time,
    }));
  }, []);


  useEffect(() => {
    let cancelled=false;
    fetch("/api/customer-profile",{cache:"no-store"})
      .then(r=>r.json())
      .then(j=>{
        if(cancelled||!j?.ok||!j.data)return;
        const d=j.data;
        const addresses=Array.isArray(d.addresses)?d.addresses as SavedAddress[]:[];
        setSavedAddresses(addresses);
        const saved=addresses.find(x=>x.isDefault);
        setForm(current=>({
          ...current,
          name:d.user?.displayName||current.name||"",
          phone:d.user?.phone||current.phone||"",
          address:saved?.addressText||d.profile?.addressText||current.address||"",
        }));
        const lat=Number(saved?.latitude??d.profile?.latitude);
        const lng=Number(saved?.longitude??d.profile?.longitude);
        if(Number.isFinite(lat)&&Number.isFinite(lng)&&lat!==0&&lng!==0)setPoint({latitude:lat,longitude:lng});
      }).catch(()=>{});
    return()=>{cancelled=true};
  }, []);

  useEffect(() => {
    const profile = localStorage.getItem("zhaoxi-customer-profile");
    if (profile) {
      try {
        const value = JSON.parse(profile);
        setForm((current) => ({ ...current, name:session?.displayName || value.name || "", phone:session?.phone || current.phone || "", address:value.address || "" }));
        if (value.latitude && value.longitude) setPoint({ latitude:Number(value.latitude), longitude:Number(value.longitude) });
      } catch { /* ignore invalid local profile */ }
    } else if (session) setForm((current) => ({ ...current, name:session.displayName || "", phone:session.phone || "" }));
  }, [session]);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/platform-services/${serviceId}?locale=${apiLocale(locale)}`, { cache:"no-store" })
      .then((response) => response.json())
      .then((data) => { const next=data?.data||null; setService(next); if(next?.id){ const saved=localStorage.getItem(`zhaoxi-service-quantity-${next.id}`); if(saved) setForm(current=>({...current,quantity:String(Math.max(1,Math.min(99,Number.parseInt(saved,10)||1)))})); } })
      .catch(() => setService(null))
      .finally(() => setLoading(false));
  }, [serviceId, locale]);

  useEffect(()=>{
    if(service?.moduleCode!=="food"||!service.organization?.id){setRestaurantStatus(null);return}
    let cancelled=false;
    const loadStatus=()=>fetch(`/api/restaurant-status/${encodeURIComponent(String(service.organization?.id))}`,{cache:"no-store"}).then(r=>r.json()).then(j=>{if(!cancelled&&j?.ok)setRestaurantStatus(j.data)}).catch(()=>{});
    void loadStatus();const timer=window.setInterval(loadStatus,10000);
    return()=>{cancelled=true;window.clearInterval(timer)}
  },[service?.moduleCode,service?.organization?.id]);

  const isFood = service?.moduleCode === "food";
  const lockedCart = cartItems.length > 0;
  const quantity = lockedCart ? cartItems.reduce((sum,item)=>sum+item.quantity,0) : Math.max(1, Number.parseInt(form.quantity || "1", 10) || 1);
  const unitPrice = numberFrom(service?.priceFrom) || 0;
  const fallbackItemSubtotal = lockedCart ? cartItems.reduce((sum,item)=>sum+item.unitPrice*item.quantity,0) : unitPrice * quantity;
  const pricingLines=Object.values(foodPricing);
  const itemBaseSubtotal=isFood&&pricingLines.length?pricingLines.reduce((sum,x)=>sum+Number(x.baseSubtotal||0),0):fallbackItemSubtotal;
  const itemDiscount=isFood&&pricingLines.length?pricingLines.reduce((sum,x)=>sum+Number(x.discount||0),0):0;
  const itemSubtotal=isFood&&pricingLines.length?pricingLines.reduce((sum,x)=>sum+Number(x.finalSubtotal||0),0):fallbackItemSubtotal;
  const couponDiscount=isFood&&couponEvaluation?.valid?Number(couponEvaluation.discountAmount||0):0;
  const itemSubtotalAfterCoupon=Math.max(0,itemSubtotal-couponDiscount);
  const foodScheduleBlocked=isFood&&pricingLines.some(x=>x.scheduledAvailable===false);
  const shippingGross = isFood ? Number(deliveryQuote?.grossFee || 0) : 0;
  const shippingSubsidy = isFood ? Number(deliveryQuote?.subsidy || 0) : 0;
  const shipping = isFood ? Number(deliveryQuote?.customerDeliveryFee || 0) : 0;
  const total = itemSubtotalAfterCoupon + shipping;
  const currency = service?.currency || "VND";
  useEffect(()=>{
    if(!isFood||!service?.id){setFoodPricing({});return}
    const timer=window.setTimeout(()=>{
      const lines=lockedCart?cartItems.map(x=>({id:x.serviceId,q:x.quantity})):[{id:service.id,q:quantity}];
      const params=new URLSearchParams({ids:lines.map(x=>x.id).join(",")});for(const line of lines)params.set(`q_${line.id}`,String(line.q));
      fetch(`/api/food-pricing?${params}`,{cache:"no-store"}).then(r=>r.json()).then(j=>{if(j?.ok)setFoodPricing(j.data||{})}).catch(()=>{});
    },100);return()=>window.clearTimeout(timer)
  },[isFood,service?.id,lockedCart,quantity,cartItems]);
  useEffect(()=>{
    const organizationId=service?.organization?.id;
    if(!isFood||!organizationId){setAvailableCoupons([]);setCouponEvaluation(null);return}
    const timer=window.setTimeout(()=>fetch(`/api/customer-coupons?organizationId=${encodeURIComponent(String(organizationId))}&itemSubtotal=${encodeURIComponent(String(itemSubtotal))}`,{cache:"no-store"}).then(r=>r.json()).then(j=>{if(j?.ok)setAvailableCoupons(j.data||[])}).catch(()=>{}),120);
    return()=>window.clearTimeout(timer)
  },[isFood,service?.organization?.id,itemSubtotal]);
  useEffect(()=>{
    if(!couponEvaluation?.valid||!couponCode.trim()||!service?.organization?.id)return;
    const timer=window.setTimeout(()=>{fetch("/api/customer-coupons",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({organizationId:service.organization?.id,code:couponCode,itemSubtotal})}).then(r=>r.json()).then(j=>{if(j?.ok)setCouponEvaluation(j.data)}).catch(()=>{})},140);
    return()=>window.clearTimeout(timer)
  },[itemSubtotal,service?.organization?.id]);
  const origin = useMemo<Point | null>(() => {
    if (!service?.organization) return null;
    const metadata = service.organization.metadata || {};
    const latitude = numberFrom(metadata.latitude);
    const longitude = numberFrom(metadata.longitude);
    if (latitude !== undefined && longitude !== undefined) return { latitude, longitude };
    return service.organization.code ? fallbackOrigins[service.organization.code] || null : null;
  }, [service]);

  useEffect(() => {
    if (!isFood || !service?.id || !point) { setDistanceKm(null);setDeliveryQuote(null);return; }
    let cancelled=false;setCalculating(true);
    fetch("/api/delivery-quote",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({serviceId:service.id,latitude:point.latitude,longitude:point.longitude})})
      .then(r=>r.json()).then(j=>{if(cancelled)return;const q=j?.data as DeliveryQuote|undefined;setDeliveryQuote(q||null);setDistanceKm(q?.distanceKm??null);if(q&&!q.eligible)setError(q.reason==="outside_service_zone"?({"zh-CN":"该地址超出商家配送范围","zh-TW":"該地址超出商家配送範圍","vi-VN":"Địa chỉ nằm ngoài vùng giao hàng của đối tác","en-US":"This address is outside the partner delivery zone","ko-KR":"파트너의 배달 가능 지역 밖의 주소예요"} as const)[locale]:({"zh-CN":"商家尚未设置配送位置","zh-TW":"商家尚未設定配送位置","vi-VN":"Đối tác chưa thiết lập vị trí giao hàng","en-US":"Partner delivery location is not configured","ko-KR":"파트너가 아직 배달 출발 위치를 설정하지 않았어요"} as const)[locale]);})
      .catch(()=>{if(!cancelled){setDistanceKm(null);setDeliveryQuote(null)}}).finally(()=>{if(!cancelled)setCalculating(false)});
    return()=>{cancelled=true};
  },[isFood,service?.id,point?.latitude,point?.longitude,locale]);

  useEffect(() => { fetch("/api/platform-payments/capabilities", { cache:"no-store" }).then(r=>r.json()).then(d=>{ if(d?.data) setPaymentCapabilities(d.data); }).catch(()=>{}); }, []);

  const quantityLabel = isFood ? ({ "zh-CN":"菜品数量", "zh-TW":"餐點數量", "vi-VN":"Số lượng món", "en-US":"Item quantity","ko-KR":"메뉴 수량" } as const)[locale] : t.quantity;

  function update(key: keyof typeof form, value: string) { setForm((current) => ({ ...current, [key]:value })); }
  function chooseAddress(address:SavedAddress){
    setForm(current=>({...current,name:address.recipientName||current.name,phone:address.recipientPhone||current.phone,address:address.addressText}));
    const latitude=Number(address.latitude),longitude=Number(address.longitude);
    if(Number.isFinite(latitude)&&Number.isFinite(longitude)&&latitude!==0&&longitude!==0)setPoint({latitude,longitude});
  }
  function changeQuantity(delta: number) { update("quantity", String(Math.max(1, Math.min(99, quantity + delta)))); }

  function couponErrorMessage(reason?:string|null){
    if(reason==="COUPON_EXPIRED")return t.couponExpired;
    if(reason==="COUPON_USAGE_LIMIT_REACHED"||reason==="COUPON_CUSTOMER_LIMIT_REACHED")return t.couponLimit;
    return t.couponInvalid;
  }
  async function applyCoupon(code=couponCode){
    const organizationId=service?.organization?.id;if(!isFood||!organizationId||!code.trim())return;
    setCouponBusy(true);setError("");
    try{const r=await fetch("/api/customer-coupons",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({organizationId,code:code.trim().toUpperCase(),itemSubtotal})});const j=await r.json();if(!r.ok||!j?.ok)throw new Error(j?.error?.code||"COUPON_INVALID");setCouponCode(String(j.data.code||code).toUpperCase());setCouponEvaluation(j.data);if(!j.data.valid)setError(couponErrorMessage(j.data.reason))}
    catch(e){setCouponEvaluation(null);setError(e instanceof Error?e.message:t.couponInvalid)}
    finally{setCouponBusy(false)}
  }
  function clearCoupon(){setCouponCode("");setCouponEvaluation(null);setError("")}

  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    if (paymentMethod === "bank_transfer" && !bankTransferConfirmed) { setError(bankTransferCopy.required); return; }
    if (!form.name.trim() || !form.phone.trim() || !form.address.trim()) { setError(t.required); return; }
    if (isFood && !point) { setError(t.locationRequired); return; }
    if(isFood&&foodScheduleBlocked){setError(t.scheduledOff);return}
    if(isFood&&restaurantStatus&&!restaurantStatus.open){
      setError(restaurantStatus.code==="platform_paused"?(restaurantStatus.pauseReason||t.platformPaused):restaurantStatus.code==="manual_paused"?(restaurantStatus.pauseReason||t.restaurantPaused):restaurantStatus.code==="closed_hours"?`${t.restaurantClosed}${restaurantStatus.businessHoursToday?.enabled?` · ${t.restaurantHours}: ${restaurantStatus.businessHoursToday.open}–${restaurantStatus.businessHoursToday.close}`:""}`:t.restaurantBusy);
      return;
    }
    if (!service) return;
    setSubmitting(true);
    try {
      const payload = {
        moduleCode:service.moduleCode,
        serviceId:service.id,
        customerName:form.name.trim(),
        customerPhone:form.phone.trim(),
        recipientPhone:form.phone.trim(),
        title:service.name || service.code,
        description:form.description.trim() || undefined,
        locale:apiLocale(locale),
        addressText:form.address.trim(),
        latitude:point?.latitude,
        longitude:point?.longitude,
        details:{
          recipientPhone:form.phone.trim(),
          scheduledDate:form.date || undefined,
          scheduledTime:form.time || undefined,
          quantity,
          unitPrice,
          items: lockedCart ? cartItems.map(item=>({serviceId:item.serviceId,name:item.name,imageUrl:item.imageUrl,quantity:item.quantity,unitPrice:item.unitPrice,subtotal:item.unitPrice*item.quantity})) : undefined,
          itemBaseSubtotal,
          itemDiscount,
          itemSubtotalBeforeCoupon:itemSubtotal,
          couponCode:couponEvaluation?.valid?couponEvaluation.code:undefined,
          couponDiscount,
          itemSubtotal:itemSubtotalAfterCoupon,
          pricingSource:"customer_preview_16.30",
          deliveryProvider,
          deliveryProviderLabel: deliveryProvider === "grab" ? "Grab" : "Xanh SM",
          deliveryPricingMode: "platform_calculated",
          deliveryDistanceKm:distanceKm,
          deliveryGrossFee:shippingGross,
          deliveryDistanceFee:Number(deliveryQuote?.distanceFee||0),
          deliveryWeatherSurcharge:Number(deliveryQuote?.weather?.surcharge||0),
          deliveryWeatherLevel:deliveryQuote?.weather?.rainLevel||"none",
          deliverySubsidy:shippingSubsidy,
          deliveryFee:shipping,
          deliveryCustomerFee:shipping,
          deliverySubsidyActive:Boolean(deliveryQuote?.subsidyActive),
          deliverySubsidyWindow:deliveryQuote?.subsidyWindow||null,
          deliveryEtaMinutes:deliveryQuote?.etaMinutes||null,
          deliveryRouteDurationMinutes:deliveryQuote?.routeDurationMinutes||null,
          deliveryZoneKm:deliveryQuote?.zoneKm||12,
          deliveryDistanceProvider:deliveryQuote?.distanceProvider||null,
          deliveryPricingSource:"backend_policy_16.25.1",
          deliveryFulfillmentMode:"external_manual",
          driverDispatchRequired:false,
          totalAmount:total,
          currency,
          paymentMethod,
          paymentCustomerConfirmed: paymentMethod === "bank_transfer" && bankTransferConfirmed,
        },
      };
      const response = await fetch("/api/platform-requests", { method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify(payload) });
      const data = await response.json().catch(() => null);
      // No usable session (a guest session that expired): sign in, then come back to this order.
      if (response.status === 401) { router.push(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`); return; }
      if (!response.ok || !data?.ok) throw new Error(data?.error?.message || "Unable to submit");
      const created = data.data;
      const existing = JSON.parse(localStorage.getItem("zhaoxi-request-codes") || "[]") as string[];
      localStorage.setItem("zhaoxi-request-codes", JSON.stringify(Array.from(new Set([created.requestCode, ...existing])).slice(0, 30)));
      localStorage.setItem("zhaoxi-customer-profile", JSON.stringify({ name:form.name.trim(), phone:form.phone.trim(), address:form.address.trim(), latitude:point?.latitude, longitude:point?.longitude }));
      if(lockedCart&&cartOrg)clearOrganization(cartOrg);
      invalidateCache("customer_orders");
      const partnerCode = data.routing?.organizationCode || service.organization?.code || "";
      const partnerName = localizeOrganizationName(locale, partnerCode, data.routing?.organizationName || service.organization?.name);
      router.push(`/request-success?code=${encodeURIComponent(created.requestCode)}&id=${encodeURIComponent(created.id)}&partner=${encodeURIComponent(partnerName)}&partnerCode=${encodeURIComponent(partnerCode)}&payment=${encodeURIComponent(paymentMethod)}&paymentReported=${paymentMethod === "bank_transfer" && bankTransferConfirmed ? "1" : "0"}`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to submit"); }
    finally { setSubmitting(false); }
  }

  if (loading) return <main className={styles.shell}><div className={styles.state}>喜<br/><small>{t.sending}</small></div></main>;
  if (!service) return <main className={styles.shell}><div className={styles.state}><Link href="/">{t.back}</Link></div></main>;
  const partnerName = localizeOrganizationName(locale, service.organization?.code, service.organization?.name);

  return <main className={styles.shell}>
    <header className={styles.header}><Link href={`/service/${service.id}`} className={styles.backButton}>‹</Link><span style={{fontWeight:800,fontSize:13,color:"#059669"}}>ZHAOXI</span></header>
    <section className={styles.card}>
      <div className={styles.serviceHead}>{service.metadata?.imageUrl ? <img className={styles.serviceHeadImage} src={String(service.metadata.imageUrl)} alt={service.name || service.code} /> : <span><CustomerServiceIcon serviceId={service.moduleCode} size={48}/></span>}<div><small>{partnerName}</small><h1>{service.name || service.code}</h1><p>{service.summary}</p></div></div>
      <h2>{t.title}</h2>
      <form onSubmit={submit} className={styles.form}>
        <label>{t.name}<input value={form.name} onChange={(event) => update("name", event.target.value)} maxLength={120} autoComplete="name" required/></label>
        <label>{t.phone}<input value={form.phone} onChange={(event) => update("phone", event.target.value)} maxLength={30} inputMode="tel" autoComplete="tel" placeholder={session?.phone || "09..."} required/></label>
        {savedAddresses.length>0&&<section className={styles.savedAddressBox}><small>{t.savedAddresses}</small><div className={styles.savedAddressRow}>{savedAddresses.slice(0,5).map(address=><button type="button" key={address.id} data-default={address.isDefault} onClick={()=>chooseAddress(address)}><b>{address.label}</b><span>{address.addressText}</span><em>{t.useAddress}</em></button>)}</div></section>}
        {!isFood && <label>{t.address}<input value={form.address} onChange={(event) => update("address", event.target.value)} maxLength={300} autoComplete="street-address" required/></label>}
        {isFood && <LocationPicker locale={locale} address={form.address} point={point} onAddress={(value) => update("address", value)} onPoint={setPoint}/>}        
        {isFood && (
          <section style={{margin:"14px 0",display:"grid",gap:10}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              <b style={{fontSize:13.5,fontWeight:750,color:"#1e293b"}}><Art3D kind="scooter" size={20}/> {t.courierTitle}</b>
              <span style={{fontSize:11,color:"#059669",fontWeight:750,background:"#ecfdf5",padding:"3px 8px",borderRadius:99}}>
                {deliveryModeCopy.tag}
              </span>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(140px, 1fr))",gap:10}}>
              {/* Option 1: Xanh SM */}
              <div
                role="button"
                tabIndex={0}
                onClick={()=>setDeliveryProvider("green_sm")}
                style={{
                  border:deliveryProvider==="green_sm"?"2px solid #00B092":"1px solid #e2e8f0",
                  background:deliveryProvider==="green_sm"?"#f0fdfa":"#ffffff",
                  borderRadius:14,
                  padding:"12px 10px",
                  cursor:"pointer",
                  display:"flex",
                  flexDirection:"column",
                  gap:6,
                  transition:"all 0.15s ease",
                  boxShadow:deliveryProvider==="green_sm"?"0 4px 14px rgba(0,176,146,0.15)":"none"
                }}
              >
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <XanhSMLogo size={24}/>
                  <div style={{
                    width:18,
                    height:18,
                    borderRadius:"50%",
                    border:deliveryProvider==="green_sm"?"5px solid #00B092":"2px solid #cbd5e1",
                    background:"#ffffff"
                  }}/>
                </div>
                <strong style={{fontSize:13,color:"#0f172a",marginTop:2}}>{t.courierXanhSM}</strong>
                <small style={{fontSize:11,color:"#64748b"}}>{t.courierSubXanhSM}</small>
              </div>

              {/* Option 2: Grab */}
              <div
                role="button"
                tabIndex={0}
                onClick={()=>setDeliveryProvider("grab")}
                style={{
                  border:deliveryProvider==="grab"?"2px solid #00B14F":"1px solid #e2e8f0",
                  background:deliveryProvider==="grab"?"#f0fdf4":"#ffffff",
                  borderRadius:14,
                  padding:"12px 10px",
                  cursor:"pointer",
                  display:"flex",
                  flexDirection:"column",
                  gap:6,
                  transition:"all 0.15s ease",
                  boxShadow:deliveryProvider==="grab"?"0 4px 14px rgba(0,177,79,0.15)":"none"
                }}
              >
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <GrabLogo size={24}/>
                  <div style={{
                    width:18,
                    height:18,
                    borderRadius:"50%",
                    border:deliveryProvider==="grab"?"5px solid #00B14F":"2px solid #cbd5e1",
                    background:"#ffffff"
                  }}/>
                </div>
                <strong style={{fontSize:13,color:"#0f172a",marginTop:2}}>{t.courierGrab}</strong>
                <small style={{fontSize:11,color:"#64748b"}}>{t.courierSubGrab}</small>
              </div>
            </div>
            <div style={{padding:"10px 12px",borderRadius:12,background:"#fffbeb",border:"1px solid #fde68a",color:"#92400e",fontSize:12,lineHeight:1.5}}>
              <span style={{display:"flex",gap:6,alignItems:"flex-start"}}><Art3D kind="sparkle" size={16}/><span>{deliveryModeCopy.note}</span></span>
            </div>
          </section>
        )}        
        <div className={styles.two}><label>{t.date}<input type="date" value={form.date} onChange={(event) => update("date", event.target.value)}/></label><label>{t.time}<input type="time" value={form.time} onChange={(event) => update("time", event.target.value)}/></label></div>
        <label>{quantityLabel}{lockedCart ? <div className={styles.lockedQuantityBox}><strong className={styles.lockedQuantityNumber}>{quantity}</strong><span className={styles.cartLockedBadge}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{display:"inline-block",verticalAlign:"middle",flexShrink:0}}><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span>{t.cartLocked}</span></span></div> : <div className={styles.quantityRow}><button type="button" className={styles.quantityButton} onClick={() => changeQuantity(-1)}>−</button><input className={styles.quantityInput} type="number" min="1" max="99" value={form.quantity} onChange={(event) => update("quantity", String(Math.max(1, Math.min(99, Number.parseInt(event.target.value || "1", 10) || 1))))}/><button type="button" className={styles.quantityButton} onClick={() => changeQuantity(1)}>+</button></div>}</label>
        <label>{t.detail}<textarea value={form.description} onChange={(event) => update("description", event.target.value)} maxLength={1500}/></label>
        {isFood&&foodScheduleBlocked&&<div className={styles.error}>{t.scheduledOff}</div>}
        {isFood&&restaurantStatus&&!restaurantStatus.open&&<div className={styles.error}>{restaurantStatus.code==="platform_paused"?(restaurantStatus.pauseReason||t.platformPaused):restaurantStatus.code==="manual_paused"?(restaurantStatus.pauseReason||t.restaurantPaused):restaurantStatus.code==="closed_hours"?`${t.restaurantClosed}${restaurantStatus.businessHoursToday?.enabled?` · ${t.restaurantHours}: ${restaurantStatus.businessHoursToday.open}–${restaurantStatus.businessHoursToday.close}`:""}`:t.restaurantBusy}</div>}

        {isFood && (
          <section className={styles.couponSection}>
            <div className={styles.sectionHeaderRow}>
              <b className={styles.sectionHeading}>{t.coupon}</b>
              {couponEvaluation?.valid && (
                <span className={styles.couponAppliedTag}>
                  ✓ {locale === "ko-KR" ? "적용됨" : locale === "vi-VN" ? "Đã áp dụng" : locale === "en-US" ? "Applied" : locale === "zh-TW" ? "已套用" : "已使用"}
                </span>
              )}
            </div>
            <div className={styles.couponInputRow}>
              <input
                className={styles.couponInput}
                value={couponCode}
                onChange={(e) => {
                  setCouponCode(e.target.value.toUpperCase());
                  setCouponEvaluation(null);
                }}
                placeholder={t.couponCode}
              />
              {couponEvaluation?.valid ? (
                <button type="button" className={styles.couponRemoveBtn} onClick={clearCoupon}>
                  {t.removeCoupon}
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.couponApplyBtn}
                  disabled={couponBusy || !couponCode.trim()}
                  onClick={() => void applyCoupon()}
                >
                  {couponBusy ? "…" : t.applyCoupon}
                </button>
              )}
            </div>
            {couponEvaluation?.valid && (
              <div className={styles.couponAppliedBanner}>
                <span style={{ fontWeight: 600, color: "#065F46" }}>
                  ✓ {couponEvaluation.title || couponEvaluation.code}
                </span>
                <strong style={{ color: "#059669", fontSize: 13 }}>
                  −{formatMoney(couponDiscount, currency)}
                </strong>
              </div>
            )}
            {availableCoupons.length > 0 && (
              <div style={{ display: "grid", gap: 6, marginTop: 2 }}>
                <small className={styles.couponListTitle}>{t.coupons}</small>
                <div className={styles.couponChips}>
                  {availableCoupons.slice(0, 6).map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      className={`${styles.couponChip} ${couponCode === c.code ? styles.couponChipActive : ""}`}
                      disabled={!c.eligible}
                      onClick={() => {
                        setCouponCode(c.code);
                        void applyCoupon(c.code);
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <strong>{c.code}</strong>
                        <span className={styles.couponChipDiscount}>
                          {c.discountType === "percent" ? `${c.discountValue}%` : `${c.discountValue.toLocaleString("vi-VN")} đ`}
                        </span>
                      </div>
                      {c.minOrderAmount > 0 && (
                        <em>
                          {t.couponMin}: {c.minOrderAmount.toLocaleString("vi-VN")} đ
                        </em>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        <section className={styles.paymentMethodSection}>
          <h3 className={styles.sectionHeading}>{t.paymentMethodTitle}</h3>
          <div style={{ display: "grid", gap: 8 }}>
            {/* Two choices only: cash, or a bank transfer — the PayOS VietQR (shown right after the order is placed)
                when the backend has PayOS, else the store's own QR. */}
            {(["cash_on_delivery", paymentCapabilities.payosQr === true ? "payos_qr" : "bank_transfer"] as PaymentMethod[]).map((method) => {
              const enabled =
                method === "cash_on_delivery" ||
                (method === "payos_qr" ? paymentCapabilities.payosQr === true && currency === "VND" : method === "bank_transfer"
                  ? Boolean(service.organization?.metadata?.paymentQrUrl)
                  : paymentCapabilities.wechatPay && currency === (paymentCapabilities.wechatPayCurrency || "CNY"));
              const isSelected = paymentMethod === method;

              const methodDescriptions: Record<string, Record<PaymentMethod, string>> = {
                "vi-VN": {
                  cash_on_delivery: "Trả tiền mặt khi nhận hàng",
                  payos_qr: "Bấm Xác nhận đặt đơn để hiện mã VietQR, quét bằng app ngân hàng bất kỳ, xác nhận tự động",
                  bank_transfer: "Chuyển khoản trực tiếp qua ngân hàng",
                  wechat_pay: "Thanh toán trực tuyến bằng WeChat Pay",
                },
                "zh-CN": {
                  cash_on_delivery: "送达时支付现金",
                  payos_qr: "确认下单后显示 VietQR，用任意越南银行 App 扫码付款，自动确认",
                  bank_transfer: "银行转账付款",
                  wechat_pay: "微信跨境在线支付",
                },
                "zh-TW": {
                  cash_on_delivery: "送達時支付現金",
                  payos_qr: "確認下單後顯示 VietQR，用任一越南銀行 App 掃碼付款，自動確認",
                  bank_transfer: "銀行轉帳付款",
                  wechat_pay: "微信跨境線上支付",
                },
                "en-US": {
                  cash_on_delivery: "Pay cash on delivery",
                  payos_qr: "Confirm the order to get a VietQR code, scan it with any Vietnamese banking app, confirmed automatically",
                  bank_transfer: "Bank transfer payment",
                  wechat_pay: "Online payment via WeChat Pay",
                },
                "ko-KR": {
                  cash_on_delivery: "받을 때 현금으로 결제",
                  payos_qr: "주문을 확인하면 VietQR이 표시되고, 베트남 은행 앱으로 스캔하면 자동으로 확인돼요",
                  bank_transfer: "계좌이체 결제",
                  wechat_pay: "WeChat Pay 온라인 결제",
                },
              };

              return (
                <label
                  key={method}
                  className={`${styles.paymentMethodCard} ${isSelected ? styles.paymentMethodCardActive : ""} ${!enabled ? styles.paymentMethodCardDisabled : ""}`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value={method}
                    checked={isSelected}
                    disabled={!enabled}
                    onChange={() => { setPaymentMethod(method); setBankTransferConfirmed(false); }}
                    style={{ display: "none" }}
                  />
                  <div className={`${styles.paymentRadioIndicator} ${isSelected ? styles.paymentRadioIndicatorActive : ""}`}>
                    {isSelected && <span className={styles.paymentRadioInner} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span className={styles.paymentMethodName}>{method === "cash_on_delivery" ? paymentMethodLabel(method, locale) : transferLabel[locale] || transferLabel["vi-VN"]}</span>
                    </div>
                    <small className={styles.paymentMethodDesc}>
                      {methodDescriptions[locale]?.[method] || methodDescriptions["vi-VN"][method]}
                    </small>
                  </div>
                  {!enabled && (
                    <span className={styles.paymentDisabledBadge}>
                      {locale === "ko-KR" ? "사용 안 함" : locale === "vi-VN" ? "Chưa kích hoạt" : locale === "en-US" ? "Not enabled" : locale === "zh-TW" ? "尚未啟用" : "尚未启用"}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
          {paymentMethod === "bank_transfer" && (
            <div className={styles.bankTransferPanel}>
              <b><Art3D kind="card" size={20}/> {bankTransferCopy.title}</b>
              {typeof service.organization?.metadata?.paymentQrUrl === "string" && <img src={service.organization.metadata.paymentQrUrl} alt={bankTransferCopy.title} className={styles.paymentQr}/>}
              <p>{bankTransferCopy.instruction}</p>
              <button type="button" className={bankTransferConfirmed ? styles.bankTransferConfirmed : ""} onClick={() => { setBankTransferConfirmed(true); setError(""); }}>
                {bankTransferConfirmed ? <><CustomerIcon name="check" size={14} style={{verticalAlign:"-2px"}}/> {bankTransferCopy.confirmed}</> : bankTransferCopy.confirm}
              </button>
            </div>
          )}
        </section>

        <section className={styles.priceSummarySection}>
          <h3 className={styles.sectionHeading}>{t.paymentSummaryTitle}</h3>
          {unitPrice > 0 ? (
            <div style={{ display: "grid", gap: 9 }}>
              <div className={styles.priceRow}>
                <span>{itemDiscount > 0 ? t.itemOriginal : t.itemPrice}</span>
                <b>{formatMoney(itemDiscount > 0 ? itemBaseSubtotal : itemSubtotal, currency)}</b>
              </div>
              {itemDiscount > 0 && (
                <div className={`${styles.priceRow} ${styles.priceRowDiscount}`}>
                  <span>{t.itemDiscount}</span>
                  <b>−{formatMoney(itemDiscount, currency)}</b>
                </div>
              )}
              {couponDiscount > 0 && (
                <div className={`${styles.priceRow} ${styles.priceRowDiscount}`}>
                  <span>{t.couponDiscount}</span>
                  <b>−{formatMoney(couponDiscount, currency)}</b>
                </div>
              )}
              {isFood && (
                <>
                  {calculating ? <div className={styles.priceRow}><span>{t.delivery}</span><b>{t.calculate}</b></div> : deliveryQuote?.eligible ? <>
                    <div className={styles.priceRow}><span>{t.delivery}</span><b>{formatMoney(Number(deliveryQuote.distanceFee || 0), currency)}</b></div>
                    <div className={styles.priceRow} style={{alignItems:"flex-start"}}><span>{weatherStatus}</span><b style={{whiteSpace:"nowrap",color:Number(weather?.surcharge||0)>0?"#b45309":"#059669"}}>{Number(weather?.surcharge||0)>0?`+${formatMoney(Number(weather?.surcharge||0),currency)}`:formatMoney(0,currency)}</b></div>
                    {shippingSubsidy > 0 && <div className={`${styles.priceRow} ${styles.priceRowDiscount}`}><span>{t.subsidy}</span><b>−{formatMoney(shippingSubsidy, currency)}</b></div>}
                    <div className={styles.priceRow}><span>{t.deliveryPay}</span><b style={{ color: "#059669", fontSize: 13, fontWeight: 750 }}>{formatMoney(shipping, currency)}</b></div>
                    {distanceKm !== null && <div className={styles.priceRow}><span>{t.distance}</span><b>{distanceKm.toFixed(1)} km</b></div>}
                  </> : <div className={styles.priceRow}><span>{t.delivery}</span><b>{t.calculate}</b></div>}
                  <div className={styles.priceRow}>
                    <span>
                      {({ "zh-CN": "配送平台", "zh-TW": "配送平台", "vi-VN": "Đơn vị vận chuyển", "en-US": "Courier service", "ko-KR": "배달 업체" } as const)[locale]}
                    </span>
                    <b style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {deliveryProvider === "grab" ? <GrabLogo size={18} /> : <XanhSMLogo size={18} />}
                      <span style={{ color: "#0F172A", fontSize: 12.5, fontWeight: 750 }}>
                        {deliveryProvider === "grab" ? "Grab" : "Xanh SM"}
                      </span>
                    </b>
                  </div>
                  {deliveryQuote?.subsidyActive && <small style={{color:"#059669"}}>{t.subsidyTime}: {deliveryQuote.subsidyWindow?.start}–{deliveryQuote.subsidyWindow?.end}</small>}
                </>
              )}
              <div className={styles.priceTotalDivider} />
              <div className={styles.priceTotalRow}>
                <span>{t.total}</span>
                <strong>{formatMoney(total, currency)}</strong>
              </div>
            </div>
          ) : (
            <p style={{ margin: 0, color: "#64748B", fontSize: 13 }}>{t.priceUnavailable}</p>
          )}
        </section>

        {error && <div className={styles.error}>{error}</div>}
        <p className={styles.privacy}>{t.privacy}</p>
        <button disabled={submitting || (paymentMethod === "bank_transfer" && !bankTransferConfirmed) || (isFood && (!point || restaurantStatus?.open===false || foodScheduleBlocked))} type="submit">{submitting ? t.sending : t.submit}</button>
      </form>
    </section>
  </main>;
}
