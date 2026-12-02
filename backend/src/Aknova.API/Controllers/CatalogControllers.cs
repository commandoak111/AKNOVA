using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Aknova.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/categories")]
[Authorize]
public sealed class CategoriesController(ICategoryService categoryService) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<IReadOnlyList<CategoryDto>>> GetAll(CancellationToken ct)
        => Ok(await categoryService.GetAllAsync(ct));

    [HttpPost]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<CategoryDto>> Create([FromBody] SaveCategoryRequest request, CancellationToken ct)
    {
        var created = await categoryService.CreateAsync(request, ct);
        return Created($"/api/categories/{created.Id}", created);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<CategoryDto>> Update(Guid id, [FromBody] SaveCategoryRequest request, CancellationToken ct)
        => Ok(await categoryService.UpdateAsync(id, request, ct));
}

[ApiController]
[Route("api/products")]
[Authorize]
public sealed class ProductsController(IProductService productService) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<IReadOnlyList<ProductDto>>> GetAll(
        [FromQuery] string? search,
        [FromQuery] Guid? categoryId,
        [FromQuery] bool lowStockOnly = false,
        CancellationToken ct = default)
        => Ok(await productService.GetAllAsync(search, categoryId, lowStockOnly, ct));

    [HttpPost]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<ProductDto>> Create([FromBody] SaveProductRequest request, CancellationToken ct)
    {
        var created = await productService.CreateAsync(request, ct);
        return Created($"/api/products/{created.Id}", created);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<ProductDto>> Update(Guid id, [FromBody] SaveProductRequest request, CancellationToken ct)
        => Ok(await productService.UpdateAsync(id, request, ct));

    [HttpGet("{id:guid}/batches")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<IReadOnlyList<ProductBatchDto>>> GetBatches(Guid id, CancellationToken ct)
        => Ok(await productService.GetBatchesAsync(id, ct));

    [HttpPost("bulk-import")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<BulkProductImportResult>> BulkImport(
        [FromBody] IReadOnlyList<BulkProductImportItem> items,
        CancellationToken ct)
        => Ok(await productService.BulkImportAsync(items, ct));

    [HttpGet("starter-packs")]
    [AllowAnonymous]
    public ActionResult<IReadOnlyList<StarterPackDto>> GetStarterPacks()
        => Ok(StarterPackCatalog.GetAllPacks());

    [HttpPost("starter-pack")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<BulkProductImportResult>> ApplyStarterPack(
        [FromBody] ApplyStarterPackRequest request,
        CancellationToken ct)
        => Ok(await productService.ApplyStarterPackAsync(request.PackCode, ct));
}

[ApiController]
[Route("api/customers")]
[Authorize]
public sealed class CustomersController(ICustomerService customerService) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<IReadOnlyList<CustomerDto>>> GetAll([FromQuery] string? search, CancellationToken ct)
        => Ok(await customerService.GetAllAsync(search, ct));

    [HttpPost]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<CustomerDto>> Create([FromBody] SaveCustomerRequest request, CancellationToken ct)
    {
        var created = await customerService.CreateAsync(request, ct);
        return Created($"/api/customers/{created.Id}", created);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager}")]
    public async Task<ActionResult<CustomerDto>> Update(Guid id, [FromBody] SaveCustomerRequest request, CancellationToken ct)
        => Ok(await customerService.UpdateAsync(id, request, ct));

    [HttpPost("{id:guid}/collect-payment")]
    [Authorize(Roles = $"{RoleNames.BusinessOwner},{RoleNames.Manager},{RoleNames.Cashier}")]
    public async Task<ActionResult<CustomerDto>> CollectDuePayment(
        Guid id,
        [FromBody] CollectDuePaymentRequest request,
        CancellationToken ct)
        => Ok(await customerService.CollectDuePaymentAsync(id, request, ct));
}

