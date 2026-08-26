using TranscriptionService.Domain; using TranscriptionService.Infrastructure; using Xunit;
namespace TranscriptionService.Tests;
public class TranscriptionProviderTests { [Fact] public async Task Mock_returns_canonical_result(){var result=await new MockOmilonTranscriptionProvider().TranscribeAsync(new AudioInput(new MemoryStream(),"memo.wav","audio/wav",Guid.NewGuid()),CancellationToken.None);Assert.Equal("omilon-mock",result.Provider);Assert.Equal("da-DK",result.Language);Assert.NotEmpty(result.Segments); } }
