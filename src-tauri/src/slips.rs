use crate::escpos::{Escpos, Side, wrap};
use serde::Deserialize;

/// An order as the web app has it (restora-web `types/order`); fields a slip does not use are ignored.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Order {
    pub daily_token: serde_json::Value,
    #[serde(rename = "type")]
    pub kind: String,
    pub items: Vec<Item>,
    #[serde(default)]
    pub subtotal: f64,
    #[serde(default)]
    pub discount: f64,
    #[serde(default)]
    pub service_charge: f64,
    #[serde(default)]
    pub tax_rate: f64,
    #[serde(default)]
    pub tax: f64,
    #[serde(default)]
    pub delivery_fee: f64,
    #[serde(default)]
    pub total: f64,
    pub payment_method: Option<String>,
    #[serde(default)]
    pub payment_status: String,
    #[serde(default)]
    pub payment_pending_sync: bool,
    #[serde(default)]
    pub status: String,
    pub table_name: Option<String>,
    pub area: Option<String>,
    pub address: Option<String>,
    pub rider: Option<String>,
    pub taken_by: Option<String>,
    pub customer: Option<Customer>,
    #[serde(default)]
    pub created_at: String,
    /// Set on a cancelled order: who cancelled it and why.
    pub cancellation: Option<Cancellation>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cancellation {
    pub reason: Option<String>,
    pub note: Option<String>,
    pub by_name: Option<String>,
}

/// The cancel reasons as staff read them (restora-backend `constants/cancel_reasons`).
fn reason_text(cancellation: &Cancellation) -> Option<String> {
    let reason = cancellation.reason.as_deref().map(|code| match code {
        "customer_left" => "Customer left",
        "wrong_order" => "Wrong order",
        "out_of_stock" => "Out of stock",
        "duplicate" => "Duplicate order",
        _ => "Other",
    });
    let note = cancellation.note.as_deref().filter(|n| !n.is_empty());
    match (reason, note) {
        (Some(r), Some(n)) => Some(format!("{r} - {n}")),
        (Some(r), None) => Some(r.to_string()),
        (None, Some(n)) => Some(n.to_string()),
        (None, None) => None,
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub name: String,
    pub qty: u32,
    #[serde(default)]
    pub price: f64,
    pub size_name: Option<String>,
    pub note: Option<String>,
    #[serde(default)]
    pub addons: Vec<Addon>,
    #[serde(default)]
    pub includes: Vec<Included>,
}

#[derive(Deserialize)]
pub struct Addon {
    pub name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Included {
    pub name: String,
    pub size_name: Option<String>,
    pub qty: u32,
}

#[derive(Deserialize)]
pub struct Customer {
    pub name: String,
    pub phone: Option<String>,
}

/// What the receipt header and footer carry; the web app sends it with the order (from `/me` workplace).
#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Header {
    #[serde(default)]
    pub restaurant: String,
    /// Branch name and address on one line.
    pub branch: Option<String>,
    pub phone: Option<String>,
    pub ntn: Option<String>,
    pub strn: Option<String>,
    pub footer: Option<String>,
    /// The logo's image file, loaded by the agent before printing (`logo::load`), never sent.
    #[serde(skip)]
    pub logo_file: Option<Vec<u8>>,
}

/// 12345.6 -> "12,346"
fn number(amount: f64) -> String {
    let whole = amount.round() as i64;
    let digits = whole.abs().to_string();
    let mut out = String::new();
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(c);
    }
    if whole < 0 { format!("-{out}") } else { out }
}

fn rs(amount: f64) -> String {
    format!("Rs {}", number(amount))
}

pub fn token(order: &Order) -> String {
    match &order.daily_token {
        serde_json::Value::String(s) => s.clone(),
        other => other.to_string(),
    }
}

fn where_line(order: &Order) -> String {
    let kind = match order.kind.as_str() {
        "dine_in" => "Dine in",
        "takeaway" => "Takeaway",
        "delivery" => "Delivery",
        other => other,
    };
    match &order.table_name {
        Some(table) => format!("{kind} - Table {table}"),
        None => kind.to_string(),
    }
}

/// Size and add-ons of a line, as `line_details.ts` writes them: "(2x Naan, Coke) Full - Raita".
fn details(item: &Item) -> String {
    let includes: Vec<String> = item
        .includes
        .iter()
        .map(|part| {
            let qty = if part.qty > 1 {
                format!("{}x ", part.qty)
            } else {
                String::new()
            };
            let size = part
                .size_name
                .as_deref()
                .map(|s| format!(" ({s})"))
                .unwrap_or_default();
            format!("{qty}{}{size}", part.name)
        })
        .collect();
    let addons: Vec<&str> = item.addons.iter().map(|a| a.name.as_str()).collect();
    [
        (!includes.is_empty()).then(|| includes.join(", ")),
        item.size_name.clone().filter(|s| !s.is_empty()),
        (!addons.is_empty()).then(|| addons.join(", ")),
    ]
    .into_iter()
    .flatten()
    .collect::<Vec<_>>()
    .join(" - ")
}

fn details_block(p: &mut Escpos, order: &Order, receipt: bool) {
    let date = chrono::DateTime::parse_from_rfc3339(&order.created_at)
        .ok()
        .map(|date| date.with_timezone(&chrono::FixedOffset::east_opt(5 * 3600).expect("PKT offset")).format("%d %b %Y, %I:%M %p").to_string())
        .unwrap_or_else(|| "Unavailable".to_string());
    p.line(&format!("Date  {date}"));
    if let Some(customer) = &order.customer {
        for line in wrap(&format!("Customer  {}", customer.name), p.width) {
            p.line(&line);
        }
        if let (true, Some(phone)) = (receipt, &customer.phone) {
            p.line(&format!("Phone  {phone}"));
        }
    }
    if order.kind == "delivery" {
        let address: Vec<&str> = [order.area.as_deref(), order.address.as_deref()]
            .into_iter()
            .flatten()
            .collect();
        if !address.is_empty() {
            for line in wrap(&format!("Address  {}", address.join(", ")), p.width) {
                p.line(&line);
            }
        }
    }
    if let Some(rider) = &order.rider {
        p.line(&format!("Rider  {rider}"));
    }
}

/// The bytes of a slip, or nothing for a kind that is not kitchen or receipt.
pub fn render(kind: &str, order: &Order, header: &Header, width: usize) -> Option<Vec<u8>> {
    match kind {
        "kitchen" => Some(kitchen(order, width)),
        "receipt" => Some(receipt(order, header, width)),
        _ => None,
    }
}

/// The kitchen slip: what to cook, big, no prices.
pub fn kitchen(order: &Order, width: usize) -> Vec<u8> {
    let mut p = Escpos::new(width);
    p.align(Side::Center);
    p.bold(true);
    p.size(2);
    p.line("KITCHEN");
    p.size(1);
    p.bold(false);
    p.rule('-');
    p.align(Side::Left);
    p.bold(true);
    p.size(2);
    p.line(&format!("#{}", token(order)));
    p.size(1);
    p.line(&where_line(order));
    p.bold(false);
    details_block(&mut p, order, false);
    p.rule('-');
    if let Some(cancellation) = &order.cancellation {
        // A big cross, then who cancelled it and why: nothing on this slip is to be made.
        p.align(Side::Center);
        p.bold(true);
        p.size(2);
        for row in [
            "X     X", " X   X ", "  X X  ", "   X   ", "  X X  ", " X   X ", "X     X",
        ] {
            p.line(row);
        }
        p.invert(true);
        p.line(" CANCELLED ");
        p.invert(false);
        p.size(1);
        p.align(Side::Left);
        if let Some(by) = &cancellation.by_name {
            p.line(&format!("By  {by}"));
        }
        if let Some(reason) = reason_text(cancellation) {
            for text in wrap(&format!("Reason: {reason}"), width) {
                p.line(&text);
            }
        }
        p.bold(false);
        p.rule('-');
    }
    for item in &order.items {
        // A line to stop making (CANCEL, from an edit or a cancel) prints white on black.
        let cut = item.name.starts_with("CANCEL ");
        p.invert(cut);
        p.bold(true);
        p.size(2);
        for (i, text) in wrap(&format!("{}x {}", item.qty, item.name), width / 2)
            .iter()
            .enumerate()
        {
            p.line(&if i == 0 {
                text.clone()
            } else {
                format!("   {text}")
            });
        }
        p.size(1);
        p.bold(false);
        let extra = details(item);
        for text in wrap(&extra, width.saturating_sub(3)).iter().chain(
            &item
                .note
                .as_deref()
                .map(|n| wrap(&format!("\"{n}\""), width - 3))
                .unwrap_or_default(),
        ) {
            p.line(&format!("   {text}"));
        }
        p.invert(false);
    }
    p.rule('-');
    p.cut();
    p.bytes
}

/// The customer's receipt. Optional lines are left off while empty.
pub fn receipt(order: &Order, header: &Header, width: usize) -> Vec<u8> {
    receipt_impl(order, header, width, false)
}

/// The driver renderer consumes a private stamp marker. Never send that marker to a RAW printer.
pub fn render_driver(kind: &str, order: &Order, header: &Header, width: usize) -> Option<Vec<u8>> {
    match kind {
        "receipt" => Some(receipt_impl(order, header, width, true)),
        "kitchen" => Some(kitchen(order, width)),
        _ => None,
    }
}

fn paid_stamp(order: &Order) -> Option<u8> {
    if order.payment_status != "paid" || order.payment_pending_sync || order.status == "cancelled" || order.cancellation.is_some() {
        return None;
    }
    Some(match order.payment_method.as_deref() {
        Some("cash") => 1,
        Some("card") => 2,
        Some("jazzcash") => 3,
        Some("easypaisa") => 4,
        Some("bank") => 5,
        _ => 0,
    })
}

pub(crate) fn stamp_method(code: u8) -> Option<&'static str> {
    match code {
        0 => Some(""),
        1 => Some("CASH"),
        2 => Some("CARD"),
        3 => Some("JAZZCASH"),
        4 => Some("EASYPAISA"),
        5 => Some("BANK"),
        _ => None,
    }
}

fn receipt_impl(order: &Order, header: &Header, width: usize, driver: bool) -> Vec<u8> {
    let mut p = Escpos::new(width);
    p.align(Side::Center);
    if let Some(image) = header
        .logo_file
        .as_deref()
        .and_then(|file| crate::logo::raster(file, width))
    {
        p.bytes.extend(image);
        p.line("");
    }
    p.bold(true);
    p.size(2);
    for text in wrap(&header.restaurant, width / 2) {
        p.line(&text);
    }
    p.size(1);
    p.bold(false);
    for text in [&header.branch, &header.phone]
        .into_iter()
        .flatten()
        .flat_map(|t| wrap(t, width))
    {
        p.line(&text);
    }
    let tax_numbers: Vec<String> = [
        header.ntn.as_ref().map(|n| format!("NTN {n}")),
        header.strn.as_ref().map(|n| format!("STRN {n}")),
    ]
    .into_iter()
    .flatten()
    .collect();
    for number in tax_numbers {
        for text in wrap(&number, width) { p.line(&text); }
    }
    p.bold(true);
    p.line(if order.payment_status == "unpaid" { "CUSTOMER BILL" } else { "INVOICE" });
    p.bold(false);
    p.rule('-');
    p.align(Side::Left);
    p.bold(true);
    for line in wrap(&format!("Order #{}", token(order)), width) { p.line(&line); }
    for line in wrap(&where_line(order), width) { p.line(&line); }
    p.bold(false);
    details_block(&mut p, order, true);
    p.rule('-');
    p.bold(true);
    p.pair("ITEM / QTY", "AMOUNT");
    p.bold(false);

    for item in &order.items {
        let value = number(item.price * item.qty as f64);
        let name = format!("{}x {}", item.qty, item.name);
        let room = width.saturating_sub(value.len() + 1).max(1);
        let lines = wrap(&name, room);
        for (i, text) in lines.iter().enumerate() {
            if i == 0 { p.pair(text, &value); } else { p.line(text); }
        }
        if item.qty > 1 { p.line(&format!("   {} @ {}", item.qty, rs(item.price))); }
        let extra = details(item);
        for text in wrap(&extra, width.saturating_sub(3)).iter().chain(
            &item
                .note
                .as_deref()
                .map(|n| wrap(&format!("\"{n}\""), width - 3))
                .unwrap_or_default(),
        ) {
            p.line(&format!("   {text}"));
        }
    }
    p.rule('-');
    let stamp = paid_stamp(order);
    if driver && let Some(code) = stamp {
        // An internal command, parsed only by driver_print. It consumes zero lines.
        p.bytes.extend([0x1d, b'~', code]);
    }
    p.pair("Subtotal", &rs(order.subtotal));
    if order.discount > 0.0 {
        p.pair("Discount", &format!("- {}", rs(order.discount)));
    }
    if order.service_charge > 0.0 {
        p.pair("Service charge", &rs(order.service_charge));
    }
    if order.payment_method.is_some() {
        p.pair(&format!("Tax ({}%)", order.tax_rate), &rs(order.tax));
    } else {
        p.pair("Tax", "Added when paid");
    }
    if order.delivery_fee > 0.0 {
        p.pair("Delivery", &rs(order.delivery_fee));
    }
    p.bold(true);
    let total = rs(order.total);
    if total.len() + 6 <= width / 2 { p.size(2); }
    p.pair("Total", &total);
    p.size(1);
    p.bold(false);
    if order.status == "cancelled" || order.cancellation.is_some() {
        p.align(Side::Center);
        p.bold(true);
        p.line("*** CANCELLED ***");
        p.bold(false);
    }
    if order.payment_pending_sync {
        p.align(Side::Center);
        p.bold(true);
        p.line("PAYMENT AWAITING SYNC");
        p.bold(false);
    } else if !driver && let Some(code) = stamp {
        let method = stamp_method(code).unwrap_or("");
        // A compact, high-contrast physical stamp on monochrome RAW thermal devices.
        // It occupies the same one line as the former PAID status.
        p.align(Side::Center);
        p.bold(true);
        p.invert(true);
        p.line(&if method.is_empty() { "  PAID  ".to_string() } else { format!("  PAID / {method}  ") });
        p.invert(false);
        p.bold(false);
    }
    if !order.payment_pending_sync && order.payment_status != "paid" {
        p.align(Side::Center);
        p.bold(true);
        p.line(if order.payment_status == "khata" { "ON ACCOUNT (KHATA)" } else { "UNPAID" });
        p.bold(false);
    }
    p.align(Side::Center);
    p.rule('-');
    for text in wrap(
        header
            .footer
            .as_deref()
            .unwrap_or("Thank you! Please come again."),
        width,
    ) {
        p.line(&text);
    }
    if let Some(name) = &order.taken_by {
        for line in wrap(&format!("Served by {name}"), width) { p.line(&line); }
    }
    p.cut();
    p.bytes
}

#[cfg(test)]
mod tests {
    use super::*;

    fn order() -> Order {
        serde_json::from_value(serde_json::json!({
            "dailyToken": 12, "type": "dine_in", "tableName": "T4", "createdAt": "2026-10-27T17:19:09Z",
            "subtotal": 2500, "discount": 0, "taxRate": 16, "tax": 400, "total": 2900, "paymentStatus": "paid", "paymentMethod": "cash",
            "items": [
                { "name": "Chicken Karahi", "qty": 1, "price": 1800, "sizeName": "Half", "note": "less spicy" },
                { "name": "Naan", "qty": 2, "price": 350, "addons": [{ "name": "Butter" }] }
            ]
        }))
        .unwrap()
    }

    /// The printable text of a slip: ESC/POS commands removed.
    fn text(bytes: &[u8]) -> String {
        let mut out = Vec::new();
        let mut i = 0;
        while i < bytes.len() {
            match bytes[i] {
                0x1b if bytes.get(i + 1) == Some(&b'@') => i += 2,
                0x1b => i += 3,
                0x1d if bytes.get(i + 1) == Some(&b'V') => i += 4,
                0x1d => i += 3,
                b => {
                    out.push(b);
                    i += 1;
                }
            }
        }
        String::from_utf8(out).unwrap()
    }

    #[test]
    fn customer_receipt_prints_service_charge_before_tax() {
        let order: Order = serde_json::from_value(serde_json::json!({
            "dailyToken": 13, "type": "dine_in", "tableName": "T2", "createdAt": "2026-11-13T10:00:00Z",
            "subtotal": 1000, "discount": 0, "serviceCharge": 100, "taxRate": 16, "tax": 176,
            "total": 1276, "paymentStatus": "paid", "paymentMethod": "cash",
            "items": [{ "name": "Burger", "qty": 1, "price": 1000 }]
        })).unwrap();
        let slip = text(&receipt(&order, &Header::default(), 48));
        assert!(slip.contains("Service charge"));
        assert!(slip.contains("Rs 100"));
        assert!(slip.contains("Tax (16%)"));
        assert!(slip.contains("Rs 176"));
        assert!(slip.contains("Rs 1,276"));
    }

    #[test]
    fn kitchen_slip_has_dishes_and_no_prices() {
        let slip = text(&kitchen(&order(), 48));
        assert!(slip.contains("#12") && slip.contains("Dine in - Table T4"));
        assert!(
            slip.contains("1x Chicken Karahi")
                && slip.contains("Half")
                && slip.contains("\"less spicy\"")
        );
        assert!(slip.contains("2x Naan") && slip.contains("Butter"));
        assert!(!slip.contains("Rs") && !slip.contains("1,800"));
    }

    #[test]
    fn cancelled_slip_has_a_cross_who_and_why_and_cut_lines() {
        let order: Order = serde_json::from_value(serde_json::json!({
            "dailyToken": "12 CANCELLED", "type": "takeaway", "createdAt": "2026-10-31T08:00:00Z",
            "items": [{ "name": "CANCEL Burger", "qty": 4 }],
            "cancellation": { "reason": "customer_left", "note": "changed mind", "byName": "Ali" }
        }))
        .unwrap();
        let bytes = kitchen(&order, 48);
        let slip = text(&bytes);
        assert!(
            slip.contains("#12 CANCELLED")
                && slip.contains("X     X")
                && slip.contains(" CANCELLED ")
        );
        assert!(slip.contains("By  Ali") && slip.contains("Reason: Customer left - changed mind"));
        assert!(slip.contains("4x CANCEL Burger"));
        // The cut line is white on black.
        assert!(bytes.windows(3).any(|w| w == [0x1d, b'B', 1]));
    }

    #[test]
    fn a_slip_without_cancel_lines_is_never_white_on_black() {
        let bytes = kitchen(&order(), 48);
        assert!(!bytes.windows(3).any(|w| w == [0x1d, b'B', 1]));
    }

    #[test]
    fn receipt_has_totals_and_fits_the_roll() {
        let header = Header {
            restaurant: "Karahi House".into(),
            ntn: Some("123".into()),
            ..Header::default()
        };
        let bytes = receipt(&order(), &header, 32);
        let slip = text(&bytes);
        assert!(
            slip.contains("Rs 2,900")
                && slip.contains("Tax (16%)")
                && slip.contains("PAID / CASH")
        );
        assert!(slip.contains("NTN 123") && slip.contains("Thank you! Please come again."));
        // Double-size lines (header, total) use half the characters; every other line fits 32.
        assert!(slip.lines().all(|l| l.len() <= 32), "{slip}");
        assert!(bytes.ends_with(&[0x1d, b'V', 66, 0]));
    }

    #[test]
    fn paid_stamp_is_driver_only_and_never_marks_pending_or_cancelled_orders() {
        for width in [32, 48] {
            let mut order = order();
            let header = Header::default();
            let raw = receipt(&order, &header, width);
            assert!(!raw.windows(2).any(|w| w == [0x1d, b'~']));
            assert!(text(&raw).contains("PAID / CASH"));
            let driver = render_driver("receipt", &order, &header, width).unwrap();
            assert!(driver.windows(3).any(|w| w == [0x1d, b'~', 1]));
            assert!(!text(&driver).contains("PAID / CASH"));
            order.payment_pending_sync = true;
            let pending = render_driver("receipt", &order, &header, width).unwrap();
            assert!(!pending.windows(2).any(|w| w == [0x1d, b'~']));
            assert!(text(&pending).contains("PAYMENT AWAITING SYNC"));
            order.payment_pending_sync = false;
            order.status = "cancelled".into();
            assert!(!render_driver("receipt", &order, &header, width).unwrap().windows(2).any(|w| w == [0x1d, b'~']));
            assert!(!text(&receipt(&order, &header, width)).contains("PAID /"));
            order.status = "completed".into();
            for status in ["unpaid", "khata"] {
                order.payment_status = status.into();
                assert!(!render_driver("receipt", &order, &header, width).unwrap().windows(2).any(|w| w == [0x1d, b'~']));
            }
        }
    }

    #[test]
    fn receipt_starts_with_the_logo_when_there_is_one() {
        let mut file = std::io::Cursor::new(Vec::new());
        image::RgbaImage::from_pixel(40, 40, image::Rgba([0, 0, 0, 255]))
            .write_to(&mut file, image::ImageFormat::Png)
            .unwrap();
        let header = Header {
            restaurant: "Karahi House".into(),
            logo_file: Some(file.into_inner()),
            ..Header::default()
        };
        let bytes = receipt(&order(), &header, 48);
        let logo = bytes
            .windows(4)
            .position(|w| w == [0x1d, b'v', b'0', 0])
            .expect("a raster image");
        let name = bytes
            .windows(12)
            .position(|w| w == b"Karahi House")
            .unwrap();
        assert!(logo < name, "the logo is above the name");
        assert!(
            !receipt(&order(), &Header::default(), 48)
                .windows(4)
                .any(|w| w == [0x1d, b'v', b'0', 0])
        );
        assert!(
            !kitchen(&order(), 48)
                .windows(4)
                .any(|w| w == [0x1d, b'v', b'0', 0]),
            "kitchen slips have no logo"
        );
    }
}
