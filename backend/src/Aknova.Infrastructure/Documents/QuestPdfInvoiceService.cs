using Aknova.Application.Common;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Aknova.Infrastructure.Documents;

public sealed class QuestPdfInvoiceService : IInvoicePdfService, ITransferChallanPdfService
{
    static QuestPdfInvoiceService()
    {
        QuestPDF.Settings.License = LicenseType.Community;
    }

    public byte[] GenerateInvoicePdf(InvoicePdfData data)
    {
        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(28);
                page.DefaultTextStyle(x => x.FontSize(10).FontColor("#0F172A"));

                page.Header().Column(col =>
                {
                    col.Item().Row(row =>
                    {
                        row.RelativeItem().Column(left =>
                        {
                            left.Item().Text(data.BusinessName).Bold().FontSize(16).FontColor("#1E3A8A");
                            left.Item().Text(data.Address).FontSize(9).FontColor("#475569");
                            left.Item().Text($"Phone: {data.Phone}  |  Email: {data.Email}").FontSize(9).FontColor("#475569");
                            if (data.IsGstRegistered && !string.IsNullOrWhiteSpace(data.Gstin))
                            {
                                left.Item().Text($"GSTIN: {data.Gstin}").SemiBold().FontSize(9);
                            }
                        });

                        row.ConstantItem(180).AlignRight().Column(right =>
                        {
                            right.Item().Text(data.IsGstRegistered ? "TAX INVOICE" : "RETAIL INVOICE")
                                .Bold().FontSize(14).FontColor("#6D28D9");
                            right.Item().Text($"Invoice #: {data.InvoiceNumber}").SemiBold();
                            right.Item().Text($"Date: {data.InvoiceDate:dd MMM yyyy HH:mm}").FontSize(9).FontColor("#475569");
                            right.Item().Text($"Status: {data.Status}").FontSize(9).Bold()
                                .FontColor(data.Status == "Cancelled" ? "#DC2626" : "#059669");
                        });
                    });

                    col.Item().PaddingTop(10).LineHorizontal(1).LineColor("#E2E8F0");
                });

                page.Content().PaddingVertical(14).Column(col =>
                {
                    col.Item().PaddingBottom(10).Column(cust =>
                    {
                        cust.Item().Text("Billed To:").SemiBold().FontSize(9).FontColor("#64748B");
                        cust.Item().Text(data.CustomerName).SemiBold();
                        if (!string.IsNullOrWhiteSpace(data.CustomerPhone))
                            cust.Item().Text($"Phone: {data.CustomerPhone}").FontSize(9);
                        if (data.IsGstRegistered && !string.IsNullOrWhiteSpace(data.CustomerGstin))
                            cust.Item().Text($"Customer GSTIN: {data.CustomerGstin}").FontSize(9);
                    });

                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(columns =>
                        {
                            columns.ConstantColumn(28);
                            columns.RelativeColumn(3);
                            columns.ConstantColumn(55);
                            columns.ConstantColumn(65);
                            columns.ConstantColumn(55);
                            columns.ConstantColumn(60);
                            columns.ConstantColumn(75);
                        });

                        table.Header(header =>
                        {
                            static IContainer HeaderStyle(IContainer c) =>
                                c.Background("#F8FAFC").BorderBottom(1).BorderColor("#CBD5E1").Padding(6);

                            header.Cell().Element(HeaderStyle).Text("#").SemiBold();
                            header.Cell().Element(HeaderStyle).Text("Item").SemiBold();
                            header.Cell().Element(HeaderStyle).AlignRight().Text("Qty").SemiBold();
                            header.Cell().Element(HeaderStyle).AlignRight().Text("Rate").SemiBold();
                            header.Cell().Element(HeaderStyle).AlignRight().Text("Disc").SemiBold();
                            header.Cell().Element(HeaderStyle).AlignRight().Text(data.TaxLabel).SemiBold();
                            header.Cell().Element(HeaderStyle).AlignRight().Text("Total").SemiBold();
                        });

                        for (var i = 0; i < data.Items.Count; i++)
                        {
                            var item = data.Items[i];
                            static IContainer CellStyle(IContainer c) =>
                                c.BorderBottom(1).BorderColor("#F1F5F9").Padding(6);

                            table.Cell().Element(CellStyle).Text((i + 1).ToString());
                            table.Cell().Element(CellStyle).Column(itemCol =>
                            {
                                itemCol.Item().Text(item.ProductName).SemiBold();
                                if (!string.IsNullOrWhiteSpace(item.HsnSac))
                                    itemCol.Item().Text($"HSN/SAC: {item.HsnSac}").FontSize(8).FontColor("#64748B");
                            });
                            table.Cell().Element(CellStyle).AlignRight().Text($"{item.Quantity:0.##} {item.Unit}");
                            table.Cell().Element(CellStyle).AlignRight().Text($"₹{item.UnitPrice:N2}");
                            table.Cell().Element(CellStyle).AlignRight().Text($"₹{item.DiscountAmount:N2}");
                            table.Cell().Element(CellStyle).AlignRight().Text($"₹{item.TaxAmount:N2}");
                            table.Cell().Element(CellStyle).AlignRight().Text($"₹{item.LineTotal:N2}").SemiBold();
                        }
                    });

                    col.Item().PaddingTop(14).Row(row =>
                    {
                        row.RelativeItem().Column(left =>
                        {
                            left.Item().Text("Payment Breakdown").SemiBold().FontSize(9).FontColor("#475569");
                            foreach (var p in data.Payments)
                            {
                                var refPart = string.IsNullOrWhiteSpace(p.ReferenceNumber) ? "" : $" (Ref: {p.ReferenceNumber})";
                                left.Item().Text($"• {p.Method}: ₹{p.Amount:N2}{refPart}").FontSize(9);
                            }
                        });

                        row.ConstantItem(220).Column(totals =>
                        {
                            totals.Item().Row(r =>
                            {
                                r.RelativeItem().Text("Subtotal:");
                                r.ConstantItem(90).AlignRight().Text($"₹{data.Subtotal:N2}");
                            });
                            totals.Item().Row(r =>
                            {
                                r.RelativeItem().Text("Discount:");
                                r.ConstantItem(90).AlignRight().Text($"-₹{data.DiscountAmount:N2}");
                            });
                            if (data.CouponDiscountAmount > 0m)
                            {
                                var codeLabel = string.IsNullOrWhiteSpace(data.CouponCode) ? "Coupon" : $"Coupon ({data.CouponCode})";
                                totals.Item().Row(r =>
                                {
                                    r.RelativeItem().Text($"  • {codeLabel}:").FontSize(8).FontColor("#059669");
                                    r.ConstantItem(90).AlignRight().Text($"-₹{data.CouponDiscountAmount:N2}").FontSize(8).FontColor("#059669");
                                });
                            }
                            totals.Item().Row(r =>
                            {
                                r.RelativeItem().Text(data.IsGstRegistered ? (data.IsInterState ? "IGST:" : "CGST + SGST:") : $"{data.TaxLabel}:");
                                r.ConstantItem(90).AlignRight().Text($"₹{data.TaxAmount:N2}");
                            });
                            if (data.IsGstRegistered && data.TaxAmount > 0m)
                            {
                                if (data.IsInterState)
                                {
                                    totals.Item().Row(r =>
                                    {
                                        r.RelativeItem().Text("  • IGST (Inter-state):").FontSize(8).FontColor("#64748B");
                                        r.ConstantItem(90).AlignRight().Text($"₹{data.TaxAmount:N2}").FontSize(8).FontColor("#64748B");
                                    });
                                }
                                else
                                {
                                    var cgst = Math.Round(data.TaxAmount / 2m, 2);
                                    var sgst = data.TaxAmount - cgst;
                                    totals.Item().Row(r =>
                                    {
                                        r.RelativeItem().Text($"  • CGST (₹{cgst:N2}) / SGST:").FontSize(8).FontColor("#64748B");
                                        r.ConstantItem(90).AlignRight().Text($"₹{sgst:N2}").FontSize(8).FontColor("#64748B");
                                    });
                                }
                            }
                            if (data.RoundOffAmount != 0m)
                            {
                                totals.Item().Row(r =>
                                {
                                    r.RelativeItem().Text("Round Off:").FontSize(9).FontColor("#64748B");
                                    var sign = data.RoundOffAmount > 0m ? "+" : "-";
                                    r.ConstantItem(90).AlignRight().Text($"{sign}₹{Math.Abs(data.RoundOffAmount):N2}").FontSize(9).FontColor("#64748B");
                                });
                            }
                            totals.Item().PaddingTop(4).BorderTop(1).BorderColor("#CBD5E1").PaddingTop(4).Row(r =>
                            {
                                r.RelativeItem().Text("Grand Total:").Bold().FontSize(12);
                                r.ConstantItem(90).AlignRight().Text($"₹{data.GrandTotal:N2}").Bold().FontSize(12).FontColor("#1E3A8A");
                            });
                            if (data.ReturnedAmount > 0m)
                            {
                                totals.Item().PaddingTop(2).Row(r =>
                                {
                                    r.RelativeItem().Text("Returned:").FontColor("#B45309");
                                    r.ConstantItem(90).AlignRight().Text($"-₹{data.ReturnedAmount:N2}").FontColor("#B45309");
                                });
                                totals.Item().Row(r =>
                                {
                                    r.RelativeItem().Text("Net Bill Total:").SemiBold();
                                    r.ConstantItem(90).AlignRight().Text($"₹{Math.Max(0m, data.GrandTotal - data.ReturnedAmount):N2}").SemiBold();
                                });
                            }
                            if (data.DueAmount > 0m)
                            {
                                totals.Item().PaddingTop(2).Row(r =>
                                {
                                    r.RelativeItem().Text("Paid:");
                                    r.ConstantItem(90).AlignRight().Text($"₹{data.PaidAmount:N2}");
                                });
                                totals.Item().Row(r =>
                                {
                                    r.RelativeItem().Text("Balance Due:").Bold().FontColor("#DC2626");
                                    r.ConstantItem(90).AlignRight().Text($"₹{data.DueAmount:N2}").Bold().FontColor("#DC2626");
                                });
                            }
                        });
                    });
                });

                page.Footer().Column(col =>
                {
                    col.Item().LineHorizontal(1).LineColor("#E2E8F0");
                    col.Item().PaddingTop(6).Row(row =>
                    {
                        row.RelativeItem().Text(data.InvoiceFooterNote).FontSize(9).FontColor("#475569");
                        row.ConstantItem(140).AlignRight().Text("Powered by AKNOVA").FontSize(8).FontColor("#94A3B8");
                    });
                });
            });
        });

        return document.GeneratePdf();
    }

    public byte[] GenerateQuotationPdf(QuotationPdfData data)
    {
        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(28);
                page.DefaultTextStyle(x => x.FontSize(10).FontColor("#0F172A"));

                page.Header().Column(col =>
                {
                    col.Item().Row(row =>
                    {
                        row.RelativeItem().Column(left =>
                        {
                            left.Item().Text(data.BusinessName).Bold().FontSize(16).FontColor("#1E3A8A");
                            left.Item().Text(data.Address).FontSize(9).FontColor("#475569");
                            left.Item().Text($"Phone: {data.Phone}  |  Email: {data.Email}").FontSize(9).FontColor("#475569");
                            if (data.IsGstRegistered && !string.IsNullOrWhiteSpace(data.Gstin))
                                left.Item().Text($"GSTIN: {data.Gstin}").SemiBold().FontSize(9);
                        });

                        row.ConstantItem(190).AlignRight().Column(right =>
                        {
                            right.Item().AlignRight().Text("QUOTATION / ESTIMATE").Bold().FontSize(13).FontColor("#7C3AED");
                            right.Item().AlignRight().Text($"Quote #: {data.QuotationNumber}").SemiBold();
                            right.Item().AlignRight().Text($"Date: {data.QuotationDate:dd MMM yyyy}").FontSize(9).FontColor("#475569");
                            right.Item().AlignRight().Text($"Valid Until: {data.ValidUntil:dd MMM yyyy}").FontSize(9).FontColor("#475569");
                            right.Item().AlignRight().Text($"Status: {data.Status}").FontSize(9);
                        });
                    });
                    col.Item().PaddingTop(8).LineHorizontal(1).LineColor("#E2E8F0");
                });

                page.Content().PaddingVertical(12).Column(col =>
                {
                    col.Item().PaddingBottom(8).Column(c =>
                    {
                        c.Item().Text("Prepared For").SemiBold().FontSize(9).FontColor("#475569");
                        c.Item().Text(data.CustomerName).SemiBold();
                        if (!string.IsNullOrWhiteSpace(data.CustomerPhone))
                            c.Item().Text($"Phone: {data.CustomerPhone}").FontSize(9);
                    });

                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(columns =>
                        {
                            columns.RelativeColumn(4);
                            columns.ConstantColumn(55);
                            columns.ConstantColumn(65);
                            columns.ConstantColumn(65);
                            columns.ConstantColumn(65);
                            columns.ConstantColumn(80);
                        });

                        static IContainer HeaderStyle(IContainer c) =>
                            c.Background("#F1F5F9").Padding(6).BorderBottom(1).BorderColor("#CBD5E1");
                        static IContainer CellStyle(IContainer c) =>
                            c.PaddingVertical(6).PaddingHorizontal(6).BorderBottom(1).BorderColor("#F1F5F9");

                        table.Header(h =>
                        {
                            h.Cell().Element(HeaderStyle).Text("Item").SemiBold();
                            h.Cell().Element(HeaderStyle).AlignRight().Text("Qty").SemiBold();
                            h.Cell().Element(HeaderStyle).AlignRight().Text("Rate").SemiBold();
                            h.Cell().Element(HeaderStyle).AlignRight().Text("Disc").SemiBold();
                            h.Cell().Element(HeaderStyle).AlignRight().Text("Tax").SemiBold();
                            h.Cell().Element(HeaderStyle).AlignRight().Text("Total").SemiBold();
                        });

                        foreach (var item in data.Items)
                        {
                            table.Cell().Element(CellStyle).Text(item.ProductName).SemiBold();
                            table.Cell().Element(CellStyle).AlignRight().Text($"{item.Quantity:0.##}");
                            table.Cell().Element(CellStyle).AlignRight().Text($"₹{item.UnitPrice:N2}");
                            table.Cell().Element(CellStyle).AlignRight().Text($"₹{item.DiscountAmount:N2}");
                            table.Cell().Element(CellStyle).AlignRight().Text($"₹{item.TaxAmount:N2}");
                            table.Cell().Element(CellStyle).AlignRight().Text($"₹{item.LineTotal:N2}").SemiBold();
                        }
                    });

                    col.Item().PaddingTop(14).AlignRight().Width(220).Column(totals =>
                    {
                        totals.Item().Row(r => { r.RelativeItem().Text("Subtotal:"); r.ConstantItem(90).AlignRight().Text($"₹{data.Subtotal:N2}"); });
                        totals.Item().Row(r => { r.RelativeItem().Text("Discount:"); r.ConstantItem(90).AlignRight().Text($"-₹{data.DiscountAmount:N2}"); });
                        totals.Item().Row(r => { r.RelativeItem().Text($"{data.TaxLabel}:"); r.ConstantItem(90).AlignRight().Text($"₹{data.TaxAmount:N2}"); });
                        totals.Item().PaddingTop(4).BorderTop(1).BorderColor("#CBD5E1").PaddingTop(4).Row(r =>
                        {
                            r.RelativeItem().Text("Estimated Total:").Bold().FontSize(12);
                            r.ConstantItem(90).AlignRight().Text($"₹{data.GrandTotal:N2}").Bold().FontSize(12).FontColor("#1E3A8A");
                        });
                    });

                    if (!string.IsNullOrWhiteSpace(data.Notes))
                        col.Item().PaddingTop(10).Text($"Notes: {data.Notes}").FontSize(9).FontColor("#475569");
                });

                page.Footer().Column(col =>
                {
                    col.Item().LineHorizontal(1).LineColor("#E2E8F0");
                    col.Item().PaddingTop(6).Row(row =>
                    {
                        row.RelativeItem().Text(data.InvoiceFooterNote).FontSize(9).FontColor("#475569");
                        row.ConstantItem(140).AlignRight().Text("Powered by AKNOVA").FontSize(8).FontColor("#94A3B8");
                    });
                });
            });
        });

        return document.GeneratePdf();
    }

    public byte[] GenerateShiftReportPdf(ShiftClosePdfData data)
    {
        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(28);
                page.DefaultTextStyle(x => x.FontSize(10).FontColor("#0F172A"));

                page.Header().Column(col =>
                {
                    col.Item().Text(data.BusinessName).Bold().FontSize(16).FontColor("#1E3A8A");
                    col.Item().Text($"{data.Address}  •  Phone: {data.Phone}").FontSize(9).FontColor("#475569");
                    col.Item().PaddingTop(6).Text("SHIFT CLOSE / Z-REPORT SUMMARY").Bold().FontSize(13).FontColor("#7C3AED");
                    col.Item().PaddingTop(6).LineHorizontal(1).LineColor("#E2E8F0");
                });

                page.Content().PaddingVertical(14).Column(col =>
                {
                    col.Item().Text($"Opened: {data.OpenedAt:dd MMM yyyy HH:mm} UTC   |   Closed: {data.ClosedAt:dd MMM yyyy HH:mm} UTC").FontSize(9);
                    col.Item().PaddingBottom(12).Text($"Closed By: {data.ClosedByName}").SemiBold();

                    void RowLine(string label, decimal amount, bool bold = false, string? color = null)
                    {
                        col.Item().PaddingVertical(4).BorderBottom(1).BorderColor("#F1F5F9").Row(r =>
                        {
                            var lbl = r.RelativeItem().Text(label);
                            var val = r.ConstantItem(120).AlignRight().Text($"₹{amount:N2}");
                            if (bold) { lbl.Bold(); val.Bold(); }
                            if (!string.IsNullOrEmpty(color)) { lbl.FontColor(color); val.FontColor(color); }
                        });
                    }

                    RowLine("Opening Drawer Float", data.OpeningFloat);
                    RowLine("Cash POS Sales", data.CashSales);
                    RowLine("Credit Due Collected (Cash)", data.CreditCollectedCash);
                    RowLine("UPI Collected", data.UpiSales);
                    RowLine("Card Collected", data.CardSales);
                    RowLine("Cash Refunds / Returns", -data.CashRefunds, color: "#DC2626");
                    RowLine("Cash Store Expenses Paid Out", -data.CashExpenses, color: "#DC2626");
                    RowLine("Expected Cash in Drawer", data.ExpectedCash, bold: true, color: "#1E3A8A");
                    RowLine("Physical Counted Cash", data.CountedCash, bold: true);
                    RowLine("Drawer Variance", data.Variance, bold: true, color: data.Variance < 0 ? "#DC2626" : "#059669");

                    if (!string.IsNullOrWhiteSpace(data.Notes))
                        col.Item().PaddingTop(10).Text($"Handover Notes: {data.Notes}").FontSize(9).FontColor("#475569");
                });

                page.Footer().AlignRight().Text("Powered by AKNOVA Z-Report").FontSize(8).FontColor("#94A3B8");
            });
        });

        return document.GeneratePdf();
    }

    public byte[] GenerateTransferChallanPdf(TransferChallanPdfData data)
    {
        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(28);
                page.DefaultTextStyle(x => x.FontSize(10).FontColor("#0F172A"));

                page.Header().Column(col =>
                {
                    col.Item().Row(row =>
                    {
                        row.RelativeItem().Column(left =>
                        {
                            left.Item().Text(data.BusinessName).Bold().FontSize(16).FontColor("#1E3A8A");
                            left.Item().Text(data.BusinessAddress).FontSize(9).FontColor("#475569");
                            left.Item().Text($"Phone: {data.BusinessPhone}").FontSize(9).FontColor("#475569");
                            if (!string.IsNullOrWhiteSpace(data.Gstin))
                                left.Item().Text($"GSTIN: {data.Gstin}").SemiBold().FontSize(9);
                        });

                        row.ConstantItem(200).AlignRight().Column(right =>
                        {
                            right.Item().Text("STOCK TRANSFER CHALLAN").Bold().FontSize(13).FontColor("#0F766E");
                            right.Item().Text($"Challan #: {data.TransferNumber}").SemiBold();
                            right.Item().Text($"Dispatched: {data.TransferDate:dd MMM yyyy HH:mm}").FontSize(9).FontColor("#475569");
                            right.Item().Text($"Status: {data.Status}").FontSize(9).Bold()
                                .FontColor(data.Status == "Cancelled" ? "#DC2626" : data.Status == "InTransit" ? "#D97706" : "#059669");
                            if (data.ReceivedAt.HasValue)
                                right.Item().Text($"Received: {data.ReceivedAt.Value:dd MMM yyyy HH:mm}").FontSize(8).FontColor("#475569");
                        });
                    });

                    col.Item().PaddingTop(10).LineHorizontal(1).LineColor("#E2E8F0");
                });

                page.Content().PaddingVertical(14).Column(col =>
                {
                    col.Item().PaddingBottom(12).Row(row =>
                    {
                        row.RelativeItem().Border(1).BorderColor("#E2E8F0").Padding(8).Column(fromCol =>
                        {
                            fromCol.Item().Text("SOURCE BRANCH (DISPATCHED FROM)").SemiBold().FontSize(8).FontColor("#64748B");
                            fromCol.Item().Text($"{data.FromBranchName} ({data.FromBranchCode})").Bold();
                            if (!string.IsNullOrWhiteSpace(data.FromBranchAddress))
                                fromCol.Item().Text(data.FromBranchAddress).FontSize(9).FontColor("#475569");
                        });
                        row.ConstantItem(14);
                        row.RelativeItem().Border(1).BorderColor("#E2E8F0").Padding(8).Column(toCol =>
                        {
                            toCol.Item().Text("DESTINATION BRANCH (SHIP TO)").SemiBold().FontSize(8).FontColor("#64748B");
                            toCol.Item().Text($"{data.ToBranchName} ({data.ToBranchCode})").Bold();
                            if (!string.IsNullOrWhiteSpace(data.ToBranchAddress))
                                toCol.Item().Text(data.ToBranchAddress).FontSize(9).FontColor("#475569");
                        });
                    });

                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(columns =>
                        {
                            columns.ConstantColumn(30);
                            columns.RelativeColumn(4);
                            columns.ConstantColumn(90);
                            columns.ConstantColumn(60);
                            columns.ConstantColumn(75);
                        });

                        table.Header(header =>
                        {
                            static IContainer HeaderStyle(IContainer c) =>
                                c.Background("#F8FAFC").BorderBottom(1).BorderColor("#CBD5E1").Padding(6);

                            header.Cell().Element(HeaderStyle).Text("#").SemiBold();
                            header.Cell().Element(HeaderStyle).Text("Product").SemiBold();
                            header.Cell().Element(HeaderStyle).Text("SKU").SemiBold();
                            header.Cell().Element(HeaderStyle).Text("Unit").SemiBold();
                            header.Cell().Element(HeaderStyle).AlignRight().Text("Qty").SemiBold();
                        });

                        for (var i = 0; i < data.Items.Count; i++)
                        {
                            var item = data.Items[i];
                            static IContainer CellStyle(IContainer c) =>
                                c.BorderBottom(1).BorderColor("#F1F5F9").Padding(6);

                            table.Cell().Element(CellStyle).Text((i + 1).ToString());
                            table.Cell().Element(CellStyle).Text(item.ProductName).SemiBold();
                            table.Cell().Element(CellStyle).Text(item.Sku ?? "—").FontSize(9).FontColor("#475569");
                            table.Cell().Element(CellStyle).Text(item.Unit).FontSize(9);
                            table.Cell().Element(CellStyle).AlignRight().Text($"{item.Quantity:0.###}").SemiBold();
                        }
                    });

                    col.Item().PaddingTop(12).Text($"Created By: {data.CreatedByName}").FontSize(9).FontColor("#475569");
                    if (!string.IsNullOrWhiteSpace(data.Notes))
                        col.Item().PaddingTop(4).Text($"Transfer Notes: {data.Notes}").FontSize(9).FontColor("#475569");
                });

                page.Footer().AlignRight().Text("Inter-Branch Delivery Challan • Powered by AKNOVA").FontSize(8).FontColor("#94A3B8");
            });
        });

        return document.GeneratePdf();
    }
}

