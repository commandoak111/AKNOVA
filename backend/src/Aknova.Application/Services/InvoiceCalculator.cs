using Aknova.Domain.Exceptions;

namespace Aknova.Application.Services;

public sealed record LineCalcInput(
    Guid? ProductId,
    string ProductName,
    string? HsnSac,
    decimal Quantity,
    decimal UnitPrice,
    decimal ItemDiscountAmount,
    decimal ProductTaxRate);

public sealed record LineCalcResult(
    Guid? ProductId,
    string ProductName,
    string? HsnSac,
    decimal Quantity,
    decimal UnitPrice,
    decimal DiscountAmount,
    decimal TaxRate,
    decimal TaxAmount,
    decimal LineTotal);

public sealed record InvoiceCalcResult(
    decimal Subtotal,
    decimal DiscountAmount,
    decimal TaxAmount,
    decimal GrandTotal,
    IReadOnlyList<LineCalcResult> Lines,
    decimal RoundOffAmount = 0m);

public static class InvoiceCalculator
{
    public static InvoiceCalcResult Calculate(
        IReadOnlyList<LineCalcInput> lines,
        decimal invoiceDiscountAmount,
        bool applyTax,
        decimal defaultTaxRate,
        bool isTaxInclusive = false,
        bool enableAutoRoundOff = false)
    {
        if (lines.Count == 0)
            throw new DomainException("An invoice must contain at least one item.");

        if (invoiceDiscountAmount < 0)
            throw new DomainException("Invoice discount cannot be negative.");

        var subtotal = 0m;
        var itemDiscountsTotal = 0m;
        var preliminaryLines = new List<(LineCalcInput Input, decimal Gross, decimal NetAfterItemDisc, decimal EffectiveTaxRate)>();

        foreach (var line in lines)
        {
            if (line.Quantity <= 0)
                throw new DomainException($"Quantity for {line.ProductName} must be greater than zero.");

            var gross = RoundMoney(line.Quantity * line.UnitPrice);
            if (line.ItemDiscountAmount < 0 || line.ItemDiscountAmount > gross)
                throw new DomainException($"Invalid discount for {line.ProductName}.");

            var netAfterItemDisc = gross - line.ItemDiscountAmount;
            var effectiveRate = applyTax
                ? (line.ProductTaxRate > 0 ? line.ProductTaxRate : defaultTaxRate)
                : 0m;

            subtotal += gross;
            itemDiscountsTotal += line.ItemDiscountAmount;
            preliminaryLines.Add((line, gross, netAfterItemDisc, effectiveRate));
        }

        var netBeforeInvoiceDisc = subtotal - itemDiscountsTotal;
        if (invoiceDiscountAmount > netBeforeInvoiceDisc)
            throw new DomainException("Invoice discount cannot exceed the post-item-discount subtotal.");

        var results = new List<LineCalcResult>(preliminaryLines.Count);
        decimal totalTax = 0m;
        decimal allocatedInvoiceDiscount = 0m;

        for (var i = 0; i < preliminaryLines.Count; i++)
        {
            var (input, gross, netAfterItemDisc, taxRate) = preliminaryLines[i];

            decimal lineInvoiceShare = 0m;
            if (invoiceDiscountAmount > 0 && netBeforeInvoiceDisc > 0)
            {
                lineInvoiceShare = i == preliminaryLines.Count - 1
                    ? invoiceDiscountAmount - allocatedInvoiceDiscount
                    : RoundMoney(invoiceDiscountAmount * (netAfterItemDisc / netBeforeInvoiceDisc));
                allocatedInvoiceDiscount += lineInvoiceShare;
            }

            var netLine = netAfterItemDisc - lineInvoiceShare;
            decimal lineTax;
            decimal lineTotal;

            if (taxRate <= 0)
            {
                lineTax = 0m;
                lineTotal = netLine;
            }
            else if (isTaxInclusive)
            {
                lineTax = RoundMoney(netLine * taxRate / (100m + taxRate));
                lineTotal = netLine;
            }
            else
            {
                lineTax = RoundMoney(netLine * (taxRate / 100m));
                lineTotal = netLine + lineTax;
            }

            totalTax += lineTax;

            results.Add(new LineCalcResult(
                input.ProductId,
                input.ProductName,
                input.HsnSac,
                input.Quantity,
                input.UnitPrice,
                input.ItemDiscountAmount + lineInvoiceShare,
                taxRate,
                lineTax,
                lineTotal));
        }

        var totalDiscount = RoundMoney(itemDiscountsTotal + invoiceDiscountAmount);
        var rawGrandTotal = isTaxInclusive
            ? RoundMoney(subtotal - totalDiscount)
            : RoundMoney(subtotal - totalDiscount + totalTax);

        var grandTotal = rawGrandTotal;
        var roundOffAmount = 0m;
        if (enableAutoRoundOff)
        {
            grandTotal = Math.Round(rawGrandTotal, 0, MidpointRounding.AwayFromZero);
            roundOffAmount = RoundMoney(grandTotal - rawGrandTotal);
        }

        return new InvoiceCalcResult(
            RoundMoney(subtotal),
            totalDiscount,
            RoundMoney(totalTax),
            grandTotal,
            results,
            roundOffAmount);
    }

    private static decimal RoundMoney(decimal value)
        => Math.Round(value, 2, MidpointRounding.AwayFromZero);
}

