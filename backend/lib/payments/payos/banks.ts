// Short names of Vietnamese banks by their NAPAS BIN (the `bin` PayOS returns for the receiving
// account), so the QR screen can say which bank to transfer to without sending anyone to a web page.
// Unknown BINs simply show no bank name.
const BANKS: Record<string, string> = {
  "970436": "Vietcombank",
  "970415": "VietinBank",
  "970418": "BIDV",
  "970405": "Agribank",
  "970422": "MB Bank",
  "970407": "Techcombank",
  "970416": "ACB",
  "970432": "VPBank",
  "970423": "TPBank",
  "970403": "Sacombank",
  "970437": "HDBank",
  "970441": "VIB",
  "970443": "SHB",
  "970431": "Eximbank",
  "970426": "MSB",
  "970448": "OCB",
  "970454": "BVBank",
  "970440": "SeABank",
  "970449": "LPBank",
  "970452": "KienlongBank",
  "970428": "Nam A Bank",
  "970425": "ABBANK",
  "970409": "Bac A Bank",
  "970412": "PVcomBank",
  "970419": "NCB",
};

export function payosBankName(bin: string | null | undefined): string | null {
  return bin ? BANKS[bin.trim()] ?? null : null;
}
