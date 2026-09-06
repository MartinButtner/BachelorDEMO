using System.Text.RegularExpressions;

namespace TranscriptionService.Services;

// The existing chart contains the 32 permanent teeth. Do not guess a quadrant.
public static class Haderup
{
    public static string Normalize(string value)
    {
        value = value.ToLowerInvariant().Replace('−', '-').Replace('–', '-');
        var words = new Dictionary<string, string>
        {
            ["plus"] = "+", ["minus"] = "-", ["en"] = "1", ["et"] = "1",
            ["to"] = "2", ["tre"] = "3", ["fire"] = "4", ["fem"] = "5",
            ["seks"] = "6", ["syv"] = "7", ["otte"] = "8"
        };
        foreach (var (word, replacement) in words)
            value = Regex.Replace(value, $@"\b{word}\b", replacement);
        return Regex.Replace(value, @"\s+", " ").Trim();
    }

    public static int? ToFdi(string? value)
    {
        if (value is null) return null;
        var token = Normalize(value).Replace(" ", "");
        if (Regex.IsMatch(token, @"^[1-4][1-8]$")) return int.Parse(token);
        if (Regex.IsMatch(token, @"^[+-][1-8]$"))
            return (token[0] == '+' ? 20 : 30) + token[1] - '0';
        if (Regex.IsMatch(token, @"^[1-8][+-]$"))
            return (token[1] == '+' ? 10 : 40) + token[0] - '0';
        return null;
    }

    public static string FromFdi(int tooth) => (tooth / 10) switch
    {
        1 => $"{tooth % 10}+", 2 => $"+{tooth % 10}",
        3 => $"-{tooth % 10}", 4 => $"{tooth % 10}-",
        _ => throw new ArgumentOutOfRangeException(nameof(tooth))
    };

    public static int[] FindTeeth(string source) => Regex.Matches(Normalize(source),
        @"(?<![\w+\-])(?:[+\-]\s*[1-8]|[1-8]\s*[+\-]|[1-4][1-8])(?![\w+\-])")
        .Select(match => ToFdi(match.Value)).OfType<int>().Distinct().ToArray();
}
