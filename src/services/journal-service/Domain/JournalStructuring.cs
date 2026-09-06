namespace JournalService.Domain;
public interface IJournalStructuringStrategy { bool Supports(string treatmentType); IReadOnlyDictionary<string,string> Structure(string transcript); }
public sealed class FillingStructuringStrategy : IJournalStructuringStrategy
{ public bool Supports(string treatmentType) => treatmentType == "Filling"; public IReadOnlyDictionary<string,string> Structure(string transcript) => new Dictionary<string,string> { ["ToothNotation"] = "+6", ["Surface"] = "distal", ["Diagnosis"] = "caries", ["Material"] = "komposit", ["Treatment"] = "fyldning", ["Anaesthesia"] = "Ja", ["Notes"] = transcript }; }
