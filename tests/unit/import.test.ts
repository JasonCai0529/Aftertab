import { describe, expect, test } from "vitest";
import { parseAmount } from "../../src/lib/import/amount";
import { detectDateOrder, parseDate } from "../../src/lib/import/dates";
import { detectDelimiter, parseCsv } from "../../src/lib/import/csv";
import { cleanMerchant, guessCategory } from "../../src/lib/import/merchant";
import { readPrefill } from "../../src/lib/import/prefill";
import { allocate, splitByItems } from "../../src/lib/import/itemSplit";
import { columnNames, guessColumns, parseOfx, readCsvRows, readStatement } from "../../src/lib/import/statement";

describe("parseAmount", () => {
  test.each([
    ["18.40", 1840, false],
    ["$18.40", 1840, false],
    ["US$18.40", 1840, false],
    ["18.40 USD", 1840, false],
    ["$1,234.56", 123456, false],
    ["1 234,56 €", 123456, false],
    ["1.234,56", 123456, false],
    ["1'234.56", 123456, false],
    ["12,50", 1250, false],
    ["12,5", 1250, false],
    ["1,234", 123400, false],
    ["1,234,567", 123456700, false],
    ["1.234.567", 123456700, false],
    ["-45.00", 4500, true],
    ["−45.00", 4500, true],
    ["-$45.00", 4500, true],
    ["$-45.00", 4500, true],
    ["(45.00)", 4500, true],
    ["45.00-", 4500, true],
    ["45.00 DR", 4500, true],
    ["45.00 CR", 4500, false],
    ["0.125", 13, false],
    ["7", 700, false],
    ["¥1,200", 120000, false],
  ])("reads %j", (text, cents, negative) => {
    expect(parseAmount(text)).toEqual({ cents, negative });
  });

  test.each(["", "abc", "  ", "12 apples 3", "1234567890123", null, undefined])("rejects %j", (bad) => {
    expect(parseAmount(bad)).toBeNull();
  });

  test("zero is never negative", () => {
    expect(parseAmount("-0.00")).toEqual({ cents: 0, negative: false });
  });
});

describe("parseDate", () => {
  test.each([
    ["2026-03-14", "2026-03-14"],
    ["2026-03-14T18:22:01Z", "2026-03-14"],
    ["2026/3/4", "2026-03-04"],
    ["20260314", "2026-03-14"],
    ["20260314120000[-5:EST]", "2026-03-14"],
    ["03/14/2026", "2026-03-14"],
    ["3/4/26", "2026-03-04"],
    ["14 Mar 2026", "2026-03-14"],
    ["14-Mar-26", "2026-03-14"],
    ["Mar 14, 2026", "2026-03-14"],
    ["March 14 2026", "2026-03-14"],
    ["Sat, Mar 14 2026", "2026-03-14"],
    ["Sept 2, 2026", "2026-09-02"],
    ["2026-12-01 10:22:33", "2026-12-01"],
  ])("reads %j", (text, iso) => {
    expect(parseDate(text)).toBe(iso);
  });

  test("reads day-first dates when told to", () => {
    expect(parseDate("04/03/2026", "dmy")).toBe("2026-03-04");
    expect(parseDate("14.03.2026", "dmy")).toBe("2026-03-14");
  });

  test.each(["", "Pending", "13/14/2026", "2026-02-30", "02/30/2026", "123456789", "1/2"])("rejects %j", (bad) => {
    expect(parseDate(bad)).toBeNull();
  });

  test("works out the order from the dates themselves", () => {
    expect(detectDateOrder(["01/02/2026", "13/02/2026"])).toBe("dmy");
    expect(detectDateOrder(["01/02/2026", "02/13/2026"])).toBe("mdy");
    expect(detectDateOrder(["01/02/2026", "02/03/2026"])).toBe("mdy");
  });
});

describe("parseCsv", () => {
  test("reads quoted cells with commas, quotes and line breaks", () => {
    const text = 'Date,Description,Amount\r\n12/01/2026,"Lula\'s, Chicago","-86.40"\n12/02/2026,"Say ""hi""\nthere",5\n\n';
    expect(parseCsv(text)).toEqual([
      ["Date", "Description", "Amount"],
      ["12/01/2026", "Lula's, Chicago", "-86.40"],
      ["12/02/2026", 'Say "hi"\nthere', "5"],
    ]);
  });

  test("finds the separator", () => {
    expect(detectDelimiter("a;b;c\n1;2,5;3")).toBe(";");
    expect(detectDelimiter("a\tb\tc\n1\t2\t3")).toBe("\t");
    expect(detectDelimiter('a,b,c\n1,"2;3",4')).toBe(",");
  });

  test("ignores a byte-order mark and a missing last line break", () => {
    expect(parseCsv("\uFEFFa,b\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("cleanMerchant and guessCategory", () => {
  test.each([
    ["SQ *BLUE BOTTLE COFFEE     SAN FRANCISCO CA", "Blue Bottle Coffee"],
    ["TST* LULA CAFE", "Lula Cafe"],
    ["PURCHASE AUTHORIZED ON 11/30 TRADER JOE S #123 S1234567890 CARD 1234", "Trader Joe's"],
    ["LOWE S #1234", "Lowe's"],
    ["AIRBNB * HMXYZ123", "Airbnb"],
    ["AMZN Mktp US*2K4L83", "AMZN Mktp US"],
    ["PG&E WEB ONLINE", "PG&E Web Online"],
    ["AMC 1234 METREON 16", "AMC Metreon 16"],
    ["POS DEBIT WHOLEFDS MKT 10234", "Wholefds Mkt"],
    ["UBER   *TRIP", "Uber"],
    ["Netflix.com", "Netflix.com"],
    ["AMAZON MKTPLACE PMTS AMZN.COM/BILL", "Amazon Mktplace Pmts Amzn.com/Bill"],
    ["12345678", "12345678"],
  ])("%j becomes %j", (raw, clean) => {
    expect(cleanMerchant(raw)).toBe(clean);
  });

  test.each([
    ["UBER EATS", "food"],
    ["UBER *TRIP", "transportation"],
    ["Blue Bottle Coffee", "food"],
    ["WHOLEFDS MKT", "food"],
    ["SHELL OIL 1234", "transportation"],
    ["Airbnb", "housing"],
    ["PG&E WEB ONLINE", "housing"],
    ["AMC THEATRES", "entertainment"],
    ["Target", "supplies"],
    ["CVS/PHARMACY", "personal"],
    ["Venmo", "other"],
  ])("%j is %j", (text, category) => {
    expect(guessCategory(text)).toBe(category);
  });

  test("uses the bank's own category label when the name doesn't say", () => {
    expect(guessCategory("ACME CORP", "Food & Drink")).toBe("food");
  });
});

describe("bank files", () => {
  test("Chase checking: posting date, negative spending", () => {
    const text = [
      "Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #",
      "DEBIT,12/03/2026,SQ *BLUE BOTTLE COFFEE,-18.40,DEBIT_CARD,1200.00,,",
      "CREDIT,12/02/2026,ZELLE FROM THEO,30.00,QUICKPAY_CREDIT,1218.40,,",
      "DEBIT,12/01/2026,WHOLEFDS MKT 10234,-86.41,DEBIT_CARD,1188.40,,",
    ].join("\n");
    const file = readStatement(text);
    expect(file.format).toBe("csv");
    expect(file.map).toMatchObject({ headerRow: 0, date: 1, description: 2, amount: 3, spending: "negative" });
    expect(file.transactions).toEqual([
      expect.objectContaining({ date: "2026-12-03", title: "Blue Bottle Coffee", amountCents: 1840, direction: "out", category: "food" }),
      expect.objectContaining({ date: "2026-12-02", amountCents: 3000, direction: "in" }),
      expect.objectContaining({ date: "2026-12-01", title: "Wholefds Mkt", amountCents: 8641, direction: "out" }),
    ]);
  });

  test("Amex: charges are positive, payments negative", () => {
    const file = readStatement(
      ["Date,Description,Amount", "12/05/2026,LYFT RIDE,24.10", "12/04/2026,AMC THEATRES,31.00", "12/01/2026,AUTOPAY PAYMENT - THANK YOU,-500.00"].join("\n")
    );
    expect(file.map?.spending).toBe("positive");
    expect(file.transactions.map((t) => [t.amountCents, t.direction, t.category])).toEqual([
      [2410, "out", "transportation"],
      [3100, "out", "entertainment"],
      [50000, "in", "other"],
    ]);
  });

  test("Capital One: separate debit and credit columns, and the bank's category", () => {
    const file = readStatement(
      [
        "Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit",
        "2026-12-04,2026-12-05,1234,ACME CORP,Dining,45.00,",
        "2026-12-03,2026-12-03,1234,CAPITAL ONE AUTOPAY PYMT,Payment/Credit,,300.00",
      ].join("\n")
    );
    expect(file.map).toMatchObject({ date: 0, description: 3, category: 4, debit: 5, credit: 6, amount: -1 });
    expect(file.transactions.map((t) => [t.date, t.amountCents, t.direction, t.category])).toEqual([
      ["2026-12-04", 4500, "out", "food"],
      ["2026-12-03", 30000, "in", "other"],
    ]);
  });

  test("Bank of America: a summary above the column names", () => {
    const file = readStatement(
      [
        "Description,,Summary Amt.",
        'Beginning balance as of 12/01/2026,,"1,000.00"',
        "",
        "Date,Description,Amount,Running Bal.",
        'Beginning balance as of 12/01/2026,,,"1,000.00"',
        '12/02/2026,"COSTCO WHSE #0423","-212.99","787.01"',
      ].join("\n")
    );
    expect(file.map).toMatchObject({ headerRow: 2, amount: 2 });
    expect(file.transactions).toHaveLength(1);
    expect(file.transactions[0]).toMatchObject({ title: "Costco Whse", amountCents: 21299, category: "supplies" });
  });

  test("Wells Fargo: no column names at all", () => {
    const file = readStatement(
      [
        '"12/03/2026","-18.40","*","","PURCHASE AUTHORIZED ON 12/02 BLUE BOTTLE COFFEE S1234 CARD 9999"',
        '"12/02/2026","1500.00","*","","PAYROLL DEPOSIT"',
      ].join("\n")
    );
    expect(file.map).toMatchObject({ headerRow: -1, date: 0, amount: 1, description: 4 });
    expect(file.transactions.map((t) => [t.title, t.direction])).toEqual([
      ["Blue Bottle Coffee", "out"],
      ["Payroll Deposit", "in"],
    ]);
  });

  test("European: semicolons, decimal commas and day-first dates", () => {
    const file = readStatement(
      ["Buchungstag;Datum;Beschreibung;Betrag", "03.12.2026;03.12.2026;REWE Markt;-23,45", "13.12.2026;13.12.2026;Miete;-800,00"].join("\n")
    );
    expect(file.map).toMatchObject({ headerRow: 0, date: 1, description: 2, amount: 3, dateOrder: "dmy" });
    expect(file.transactions.map((t) => [t.date, t.amountCents])).toEqual([
      ["2026-12-03", 2345],
      ["2026-12-13", 80000],
    ]);
  });

  test("Apple Card: prefers the clean merchant name", () => {
    const rows = parseCsv(
      [
        "Transaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By",
        "12/05/2026,12/06/2026,BLUE BOTTLE COFFEE 300 WEBSTER ST,Blue Bottle Coffee,Restaurants,Purchase,18.40,Maya",
        "12/05/2026,12/05/2026,LYFT 123 MAIN ST,Lyft,Transportation,Purchase,9.10,Maya",
        "12/04/2026,12/04/2026,ACH DEPOSIT INTERNET TRANSFER,Payment,Payment,Payment,-200.00,Maya",
      ].join("\n")
    );
    const map = guessColumns(rows)!;
    expect(map).toMatchObject({ description: 3, amount: 6, spending: "positive" });
    expect(readCsvRows(rows, map)[0]).toMatchObject({ title: "Blue Bottle Coffee", amountCents: 1840, direction: "out" });
    expect(columnNames(rows, map)[3]).toBe("Merchant");
  });

  test("flipping the sign setting swaps money in and out", () => {
    const rows = parseCsv("Date,Description,Amount\n12/01/2026,A,-5\n12/02/2026,B,-6\n12/03/2026,C,7");
    const map = guessColumns(rows)!;
    expect(readCsvRows(rows, map).map((t) => t.direction)).toEqual(["out", "out", "in"]);
    expect(readCsvRows(rows, { ...map, spending: "positive" }).map((t) => t.direction)).toEqual(["in", "in", "out"]);
  });

  test("not a statement", () => {
    expect(readStatement("hello\nworld").transactions).toEqual([]);
    expect(readStatement("").map).toBeNull();
  });

  test("OFX and QFX", () => {
    const ofx = `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203120000[-5:EST]<TRNAMT>-18.40<FITID>1<NAME>BLUE BOTTLE COFFEE<MEMO>SAN FRANCISCO
</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261202<TRNAMT>30.00<FITID>2<NAME>ZELLE FROM THEO
</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261201<TRNAMT>-12.00<FITID>3<NAME>BARNES &amp; NOBLE</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const file = readStatement(ofx);
    expect(file.format).toBe("ofx");
    expect(file.transactions.map((t) => [t.date, t.title, t.amountCents, t.direction])).toEqual([
      ["2026-12-03", "Blue Bottle Coffee San Francisco", 1840, "out"],
      ["2026-12-02", "Zelle From Theo", 3000, "in"],
      ["2026-12-01", "Barnes & Noble", 1200, "out"],
    ]);
    expect(parseOfx("<OFX></OFX>")).toEqual([]);
  });
});

describe("readPrefill", () => {
  const today = "2026-12-11";

  test("reads an Apple Pay link", () => {
    expect(readPrefill("?from=applepay&amount=$18.40&title=Blue%20Bottle%20Coffee", today)).toEqual({
      title: "Blue Bottle Coffee",
      totalCents: 1840,
      date: null,
      category: "food",
      source: "applepay",
    });
  });

  test("puts an unencoded & back into the merchant's name", () => {
    expect(readPrefill("?from=applepay&amount=12&title=Barnes & Noble", today)?.title).toBe("Barnes & Noble");
    expect(readPrefill("?title=A&W&amount=9.50", today)).toMatchObject({ title: "A&W", totalCents: 950 });
  });

  test("survives a stray percent sign and plus signs", () => {
    expect(readPrefill("?title=50%+off+sale", today)?.title).toBe("50% off sale");
  });

  test("ignores amounts, dates and categories it can't use", () => {
    expect(readPrefill("?title=Rent&amount=free&date=2027-01-01&category=yachts", today)).toEqual({
      title: "Rent",
      totalCents: null,
      date: null,
      category: "housing",
      source: "link",
    });
    expect(readPrefill("?amount=200000", today)).toBeNull();
  });

  test("reads a full link", () => {
    expect(readPrefill("?title=Cabin&amount=1,200.00&date=2026-11-02&category=housing", today)).toMatchObject({
      totalCents: 120000,
      date: "2026-11-02",
      category: "housing",
    });
  });

  test("nothing to fill in", () => {
    expect(readPrefill("", today)).toBeNull();
    expect(readPrefill("?with=abc&tag=Trip", today)).toBeNull();
  });
});

describe("splitting by item", () => {
  const items = [
    { id: "a", name: "Burger", amountCents: 1800 },
    { id: "b", name: "Salad", amountCents: 1400 },
    { id: "c", name: "Fries", amountCents: 600 },
  ];

  test("allocate shares in proportion and never loses a cent", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(allocate(10, [0, 0])).toEqual([5, 5]);
    for (let amount = -97; amount < 400; amount += 13) {
      const weights = [7, 0, 23, 1];
      expect(allocate(amount, weights).reduce((s, p) => s + p, 0)).toBe(amount);
    }
  });

  test("each pays for what they had, plus tax and tip in proportion", () => {
    // Maya had the burger, Theo the salad, they shared the fries. Tax and tip: $7.60.
    const result = splitByItems(4560, items, { a: ["maya"], b: ["theo"], c: ["maya", "theo"] }, ["maya", "theo"]);
    expect(result.itemsCents).toBe(3800);
    expect(result.extraCents).toBe(760);
    expect(result.shares).toEqual({ maya: 2520, theo: 2040 });
    expect(result.emptyUid).toBeNull();
  });

  test("an item nobody claimed is shared by everyone", () => {
    const result = splitByItems(3800, items, {}, ["maya", "theo"]);
    expect(result.shares).toEqual({ maya: 1900, theo: 1900 });
  });

  test("a discount comes off in proportion too", () => {
    const result = splitByItems(3400, items, { a: ["maya"], b: ["theo"], c: ["theo"] }, ["maya", "theo"]);
    expect(result.shares.maya! + result.shares.theo!).toBe(3400);
    expect(result.shares).toEqual({ maya: 1611, theo: 1789 });
  });

  test("someone with nothing to pay is flagged", () => {
    const result = splitByItems(3800, items, { a: ["maya"], b: ["maya"], c: ["maya"] }, ["maya", "theo", "sam"]);
    expect(result.emptyUid).toBe("theo");
  });

  test("ignores claims by people no longer on the bill", () => {
    const result = splitByItems(1800, [items[0]!], { a: ["sam"] }, ["maya", "theo"]);
    expect(result.shares).toEqual({ maya: 900, theo: 900 });
  });

  test("always adds up to the total", () => {
    for (let total = 3000; total < 6000; total += 37) {
      const r = splitByItems(total, items, { a: ["x"], c: ["y", "z"] }, ["x", "y", "z"]);
      expect(Object.values(r.shares).reduce((s, c) => s + c, 0)).toBe(total);
    }
  });
});

test("column names it doesn't know are still treated as names", () => {
  const file = readStatement(["Tag;Wert;Text", "03.12.2026;-23,45;REWE Markt", "13.12.2026;-8,00;Bäckerei"].join("\n"));
  expect(file.map).toMatchObject({ headerRow: 0, date: 0, amount: 1, description: 2, dateOrder: "dmy" });
  expect(file.transactions).toHaveLength(2);
});
