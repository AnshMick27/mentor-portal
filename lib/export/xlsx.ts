import "server-only";
import ExcelJS from "exceljs";
import { toIstInputValue } from "@/lib/dates/ist";

// Shared by every Excel download: one look, one way to turn a workbook into a response.

export const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function newWorkbook(now: Date): ExcelJS.Workbook {
  const book = new ExcelJS.Workbook();
  book.creator = "CDC Mentor Portal";
  book.created = now;
  return book;
}

/** Bold, frozen header row so the sheet stays readable when scrolled. */
export function styleHeader(sheet: ExcelJS.Worksheet): void {
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

/** Copied into a plain ArrayBuffer-backed array, which `new Response(...)` accepts as a body. */
export async function workbookBytes(book: ExcelJS.Workbook): Promise<Uint8Array<ArrayBuffer>> {
  const written = new Uint8Array(await book.xlsx.writeBuffer());
  const bytes = new Uint8Array(new ArrayBuffer(written.byteLength));
  bytes.set(written);
  return bytes;
}

/** A download named `<prefix>-YYYY-MM-DD.xlsx`, dated in IST. */
export function xlsxResponse(bytes: Uint8Array<ArrayBuffer>, prefix: string, now: Date): Response {
  return new Response(bytes, {
    headers: {
      "content-type": XLSX_CONTENT_TYPE,
      "content-disposition": `attachment; filename="${prefix}-${toIstInputValue(now.toISOString()).slice(0, 10)}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
