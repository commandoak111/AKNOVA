using Aknova.Application.Services;
using Aknova.Domain.Exceptions;

namespace Aknova.UnitTests;

public class InvoiceCalculatorTests
{
    [Fact]
    public void Calculate_GstInvoice_ComputesSubtotalDiscountTaxAndGrandTotal()
    {
        var lines = new List<LineCalcInput>
        {
            new(Guid.NewGuid(), "Rice 5kg", "1006", 2m, 500m, 50m, 5m),
            new(Guid.NewGuid(), "Cooking Oil 1L", "1507", 1m, 200m, 0m, 12m)
        };

        // Line 1: gross 1000 - disc 50 = 950; tax 5% = 47.50; total = 997.50
        // Line 2: gross 200 - disc 0 = 200; tax 12% = 24.00; total = 224.00
        var result = InvoiceCalculator.Calculate(lines, invoiceDiscountAmount: 0m, applyTax: true, defaultTaxRate: 18m);

        Assert.Equal(1200m, result.Subtotal);
        Assert.Equal(50m, result.DiscountAmount);
        Assert.Equal(71.50m, result.TaxAmount);
        Assert.Equal(1221.50m, result.GrandTotal);
    }

    [Fact]
    public void Calculate_NonGstInvoice_AppliesZeroTax()
    {
        var lines = new List<LineCalcInput>
        {
            new(Guid.NewGuid(), "Notebook", null, 3m, 100m, 0m, 18m)
        };

        var result = InvoiceCalculator.Calculate(lines, invoiceDiscountAmount: 20m, applyTax: false, defaultTaxRate: 0m);

        Assert.Equal(300m, result.Subtotal);
        Assert.Equal(20m, result.DiscountAmount);
        Assert.Equal(0m, result.TaxAmount);
        Assert.Equal(280m, result.GrandTotal);
    }

    [Fact]
    public void Calculate_TaxInclusiveGstInvoice_ExtractsTaxWithoutIncreasingGrandTotal()
    {
        var lines = new List<LineCalcInput>
        {
            new(Guid.NewGuid(), "Soap Pack", "3401", 1m, 118m, 0m, 18m)
        };

        var result = InvoiceCalculator.Calculate(lines, invoiceDiscountAmount: 0m, applyTax: true, defaultTaxRate: 18m, isTaxInclusive: true);

        Assert.Equal(118m, result.Subtotal);
        Assert.Equal(18m, result.TaxAmount);
        Assert.Equal(118m, result.GrandTotal);
    }

    [Fact]
    public void Calculate_InvoiceDiscountExceedingSubtotal_ThrowsDomainException()
    {
        var lines = new List<LineCalcInput>
        {
            new(Guid.NewGuid(), "Pen", null, 1m, 50m, 0m, 0m)
        };

        Assert.Throws<DomainException>(() =>
            InvoiceCalculator.Calculate(lines, invoiceDiscountAmount: 60m, applyTax: false, defaultTaxRate: 0m));
    }
}

