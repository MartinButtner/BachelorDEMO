using JournalService.Domain; using Xunit;
namespace JournalService.Tests;
public class JournalStructuringTests { [Fact] public void Filling_transcript_maps_to_structured_fields(){var values=new FillingStructuringStrategy().Structure("Tand +6 distal caries. Der blev lagt kompositfyldning efter lokalbedøvelse.");Assert.Equal("+6",values["ToothNotation"]);Assert.Equal("distal",values["Surface"]);Assert.Equal("komposit",values["Material"]);Assert.Equal("Ja",values["Anaesthesia"]);} }
