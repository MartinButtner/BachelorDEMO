using MemoService.Domain;
using Xunit;
namespace MemoService.Tests;
public class MemoTests
{
 [Fact] public void Memo_can_follow_review_lifecycle(){var memo=new Memo("p-001","Filling","Upload","a.wav");memo.MoveTo(MemoStatus.AudioProcessing);memo.MoveTo(MemoStatus.AudioProcessed);memo.MoveTo(MemoStatus.Transcribing);memo.MoveTo(MemoStatus.Transcribed);memo.MoveTo(MemoStatus.Structuring);memo.SetDraft(Guid.NewGuid());memo.MoveTo(MemoStatus.Approved);Assert.Equal(MemoStatus.Approved,memo.Status);}
 [Fact] public void Memo_can_fail(){var memo=new Memo("p-001","Filling","Upload","a.wav");memo.Fail("downstream unavailable");Assert.Equal(MemoStatus.Failed,memo.Status);Assert.Equal("downstream unavailable",memo.ErrorMessage);}
}
