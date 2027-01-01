using System.Globalization;

namespace VeyraLabs.Api.Data;

// For sizing and deleting data a part at a time. Table and column names are only ever the app's own constants.
public sealed partial class Store
{
    public bool HasTable(string table) =>
        Query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=$n", _ => true, ("$n", table)).Count > 0;

    public List<string> Keys(string table, string column) => Query($"SELECT {column} FROM {table}", r => r.GetString(0));

    /// <summary>How many rows there are and roughly what they take, optionally only those whose column is in the set.</summary>
    public (int Rows, long Bytes) Measure(string table, string? column = null, IReadOnlySet<string>? keys = null)
    {
        if (!HasTable(table)) return default;
        var sizes = Query($"SELECT * FROM {table}", r =>
        {
            if (column is not null && !keys!.Contains(r.GetString(r.GetOrdinal(column)))) return -1L;
            long size = 0;
            for (var i = 0; i < r.FieldCount; i++)
                if (!r.IsDBNull(i)) size += r.GetValue(i) is byte[] bytes ? bytes.Length
                    : System.Text.Encoding.UTF8.GetByteCount(Convert.ToString(r.GetValue(i), CultureInfo.InvariantCulture)!);
            return size;
        }).Where(size => size >= 0).ToArray();
        return (sizes.Length, sizes.Sum());
    }

    /// <summary>Deletes every row, or only those whose column is one of the keys.</summary>
    public void DeleteRows(string table, string? column = null, IEnumerable<string>? keys = null)
    {
        if (!HasTable(table)) return;
        if (column is null) Execute($"DELETE FROM {table}");
        else foreach (var key in keys!) Execute($"DELETE FROM {table} WHERE {column}=$k", ("$k", key));
    }

    /// <summary>Gives the space of deleted rows back.</summary>
    public void Compact()
    {
        Execute("VACUUM");
        Execute("PRAGMA wal_checkpoint(TRUNCATE)");
    }
}
