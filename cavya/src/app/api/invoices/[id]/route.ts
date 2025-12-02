import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { generateInvoiceNumber } from "@/utils/constants";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const { id } = await params;
  const numericId = Number(id);

  if (isNaN(numericId)) {
    return NextResponse.json({ error: "Invalid invoice ID" }, { status: 400 });
  }

  const { data: transaction, error } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", numericId)
    .single();

  if (error || !transaction) {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  }

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]);

  const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const { width, height } = page.getSize();
  const black = rgb(0, 0, 0);

  const margin = 40;
  const leftX = margin;
  const rightX = width - margin;

  // Company Logo and Title
  try {
    const logoResponse = await fetch(
      "https://app.cavya.ai/cavya-ai-cropped-bgremoved.png"
    );
    const logoBytes = await logoResponse.arrayBuffer();
    const logoImage = await pdfDoc.embedPng(logoBytes);
    const logoWidth = 120;
    const logoHeight = logoWidth * (logoImage.height / logoImage.width);

    page.drawImage(logoImage, {
      x: leftX,
      y: height - logoHeight - 40,
      width: logoWidth,
      height: logoHeight,
    });
  } catch (e) {
    console.log("Logo failed to load:", e);
    // Fallback text logo
    page.drawText("Cavya.ai", {
      x: leftX,
      y: height - 60,
      size: 24,
      font: helveticaBold,
      color: black,
    });
  }

  // INVOICE title
  page.drawText("INVOICE", {
    x: width / 2 - 40,
    y: height - 120,
    size: 20,
    font: helveticaBold,
    color: black,
  });

  // "Original for Recipient" text
  page.drawText("Original for Recipient", {
    x: rightX - 120,
    y: height - 120,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  // Main table border
  const tableTop = height - 140;
  const tableHeight = 400;
  const tableBottom = tableTop - tableHeight;

  // Draw main table border
  page.drawRectangle({
    x: leftX,
    y: tableBottom,
    width: rightX - leftX,
    height: tableHeight,
    borderColor: black,
    borderWidth: 2,
  });

  // Header row with "From" section
  const headerHeight = 100;
  page.drawRectangle({
    x: leftX,
    y: tableTop - headerHeight,
    width: (rightX - leftX) * 0.6,
    height: headerHeight,
    borderColor: black,
    borderWidth: 1,
  });

  page.drawText("From", {
    x: leftX + 10,
    y: tableTop - 20,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  page.drawText("MILESTONE LOCALIZATION UK LIMITED", {
    x: leftX + 10,
    y: tableTop - 35,
    size: 11,
    font: helveticaBold,
    color: black,
  });

  page.drawText("Corner Oak", {
    x: leftX + 10,
    y: tableTop - 50,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  page.drawText("1 Homer Road", {
    x: leftX + 10,
    y: tableTop - 65,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  page.drawText("Solihull, West Midlands", {
    x: leftX + 10,
    y: tableTop - 80,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  page.drawText("B91 3QG, United Kingdom", {
    x: leftX + 10,
    y: tableTop - 95,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  // Invoice details section (right side)
  const invoiceDetailsX = leftX + (rightX - leftX) * 0.6;

  // Invoice Number cell
  page.drawRectangle({
    x: invoiceDetailsX,
    y: tableTop - 50,
    width: (rightX - invoiceDetailsX) * 0.6,
    height: 50,
    borderColor: black,
    borderWidth: 1,
  });

  page.drawText("Invoice Number", {
    x: invoiceDetailsX + 10,
    y: tableTop - 20,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  const invoiceNumber = generateInvoiceNumber(
    new Date(transaction.created_at),
    transaction.id
  );
  page.drawText(invoiceNumber, {
    x: invoiceDetailsX + 10,
    y: tableTop - 40,
    size: 12,
    font: helveticaBold,
    color: black,
  });

  // Invoice Date cell
  page.drawRectangle({
    x: invoiceDetailsX + (rightX - invoiceDetailsX) * 0.6,
    y: tableTop - 50,
    width: (rightX - invoiceDetailsX) * 0.4,
    height: 50,
    borderColor: black,
    borderWidth: 1,
  });

  page.drawText("Invoice Date", {
    x: invoiceDetailsX + (rightX - invoiceDetailsX) * 0.6 + 10,
    y: tableTop - 20,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  const invoiceDate = new Date(transaction.created_at).toLocaleDateString(
    "en-US",
    {
      year: "numeric",
      month: "long",
      day: "numeric",
    }
  );

  page.drawText(invoiceDate, {
    x: invoiceDetailsX + (rightX - invoiceDetailsX) * 0.6 + 6,
    y: tableTop - 40,
    size: 11,
    font: helveticaBold,
    color: black,
  });

  // "Billed to" section
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const billedToName =
    `${user?.user_metadata?.first_name ?? ""} ${
      user?.user_metadata?.last_name ?? ""
    }`.trim() || "Customer";
  const billedToEmail = user?.email || "";

  page.drawRectangle({
    x: leftX,
    y: tableTop - headerHeight - 60,
    width: rightX - leftX,
    height: 60,
    borderColor: black,
    borderWidth: 1,
  });

  page.drawText(`BILLED TO: ${billedToName}`, {
    x: leftX + 10,
    y: tableTop - headerHeight - 25,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  // page.drawText(`${billedToName}`, {
  //   x: leftX + 10,
  //   y: tableTop - headerHeight - 40,
  //   size: 11,
  //   font: helveticaBold,
  //   color: black,
  // });

  page.drawText("EMAIL ID: ", {
    x: leftX + 10,
    y: tableTop - headerHeight - 50,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  page.drawText(` ${billedToEmail}`, {
    x: leftX + 100,
    y: tableTop - headerHeight - 50,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  // Items table header
  const itemsTableTop = tableTop - headerHeight - 60;

  // SI No. column
  page.drawRectangle({
    x: leftX,
    y: itemsTableTop - 40,
    width: 80,
    height: 40,
    borderColor: black,
    borderWidth: 1,
  });

  page.drawText("SI No.", {
    x: leftX + 25,
    y: itemsTableTop - 25,
    size: 10,
    font: helveticaBold,
    color: black,
  });

  // Description column
  page.drawRectangle({
    x: leftX + 80,
    y: itemsTableTop - 40,
    width: 300,
    height: 40,
    borderColor: black,
    borderWidth: 1,
  });

  page.drawText("Description", {
    x: leftX + 200,
    y: itemsTableTop - 25,
    size: 10,
    font: helveticaBold,
    color: black,
  });

  // Amount column
  page.drawRectangle({
    x: leftX + 380,
    y: itemsTableTop - 40,
    width: rightX - leftX - 380,
    height: 40,
    borderColor: black,
    borderWidth: 1,
  });

  page.drawText("Amount", {
    x: leftX + 430,
    y: itemsTableTop - 20,
    size: 10,
    font: helveticaBold,
    color: black,
  });

  page.drawText("USD", {
    x: leftX + 430,
    y: itemsTableTop - 30,
    size: 10,
    font: helveticaBold,
    color: black,
  });

  // Items row
  const itemRowHeight = 100;

  // SI No. cell
  page.drawRectangle({
    x: leftX,
    y: itemsTableTop - 40 - itemRowHeight,
    width: 80,
    height: itemRowHeight,
    borderColor: black,
    borderWidth: 1,
  });

  page.drawText("1", {
    x: leftX + 35,
    y: itemsTableTop - 80,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  // Description cell
  page.drawRectangle({
    x: leftX + 80,
    y: itemsTableTop - 40 - itemRowHeight,
    width: 300,
    height: itemRowHeight,
    borderColor: black,
    borderWidth: 1,
  });

  const packageName = transaction.package_name || "Standard Package";
  const credits = transaction.credits || 1;

  page.drawText(packageName, {
    x: leftX + 90,
    y: itemsTableTop - 60,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  page.drawText(`Credits: ${credits}`, {
    x: leftX + 90,
    y: itemsTableTop - 80,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  // Amount cell
  page.drawRectangle({
    x: leftX + 380,
    y: itemsTableTop - 40 - itemRowHeight,
    width: rightX - leftX - 380,
    height: itemRowHeight,
    borderColor: black,
    borderWidth: 1,
  });

  const amount = transaction.amount.toFixed(2);
  page.drawText(`$${amount}`, {
    x: leftX + 430,
    y: itemsTableTop - 80,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  // Amount in words row
  const wordsRowTop = itemsTableTop - 40 - itemRowHeight;

  page.drawRectangle({
    x: leftX,
    y: wordsRowTop - 30,
    width: 380,
    height: 30,
    borderColor: black,
    borderWidth: 1,
  });

  page.drawText("(In Words) :", {
    x: leftX + 10,
    y: wordsRowTop - 20,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  // Convert amount to words (simplified)
  const amountInWords = convertAmountToWords(transaction.amount);
  page.drawText(amountInWords, {
    x: leftX + 80,
    y: wordsRowTop - 20,
    size: 10,
    font: helveticaFont,
    color: black,
  });

  // Total cell
  page.drawRectangle({
    x: leftX + 380,
    y: wordsRowTop - 30,
    width: rightX - leftX - 380,
    height: 30,
    borderColor: black,
    borderWidth: 1,
  });

  page.drawText("Total: ", {
    x: leftX + 400,
    y: wordsRowTop - 20,
    size: 10,
    font: helveticaBold,
    color: black,
  });
  page.drawText(`$${amount}`, {
    x: leftX + 470,
    y: wordsRowTop - 20,
    size: 10,
    font: helveticaBold,
    color: black,
  });

  const pdfBytes = await pdfDoc.save();

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${invoiceNumber}.pdf"`,
    },
  });
}

// Helper function to convert amount to words (simplified version)
function convertAmountToWords(amount: number): string {
  const ones = [
    "",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
  ];
  const teens = [
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
  ];
  const tens = [
    "",
    "",
    "twenty",
    "thirty",
    "forty",
    "fifty",
    "sixty",
    "seventy",
    "eighty",
    "ninety",
  ];

  if (amount === 0) return "zero dollars";

  const dollars = Math.floor(amount);
  const cents = Math.round((amount - dollars) * 100);

  let result = "";

  if (dollars < 10) {
    result = ones[dollars];
  } else if (dollars < 20) {
    result = teens[dollars - 10];
  } else if (dollars < 100) {
    result =
      tens[Math.floor(dollars / 10)] +
      (dollars % 10 ? " " + ones[dollars % 10] : "");
  } else if (dollars < 1000) {
    result = ones[Math.floor(dollars / 100)] + " hundred";
    const remainder = dollars % 100;
    if (remainder > 0) {
      if (remainder < 10) {
        result += " " + ones[remainder];
      } else if (remainder < 20) {
        result += " " + teens[remainder - 10];
      } else {
        result +=
          " " +
          tens[Math.floor(remainder / 10)] +
          (remainder % 10 ? " " + ones[remainder % 10] : "");
      }
    }
  }

  result += dollars === 1 ? " dollar" : " dollars";

  if (cents > 0) {
    result += " and " + cents + (cents === 1 ? " cent" : " cents");
  }

  return result.charAt(0).toUpperCase() + result.slice(1);
}
