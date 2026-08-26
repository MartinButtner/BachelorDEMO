using MemoService.Domain; using Microsoft.EntityFrameworkCore;
namespace MemoService.Infrastructure;
public sealed class MemoDb(DbContextOptions<MemoDb> options) : DbContext(options) { public DbSet<Memo> Memos => Set<Memo>(); protected override void OnModelCreating(ModelBuilder model){model.HasDefaultSchema("memo");model.Entity<Memo>().HasKey(x=>x.Id);model.Entity<Memo>().Property(x=>x.Status).HasConversion<string>();model.Entity<Memo>().HasIndex(x=>x.CreatedAt);} }
