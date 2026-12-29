using VeyraLabs.Api.Ai;

namespace VeyraLabs.Api.Data;

// Conversations with the local model: the tutor beside a problem, and the chat that makes new ones.
public sealed partial class Store
{
    public ILookup<string, TutorMessage> AllTutorMessages() => Query("SELECT attempt_id, role, content, at FROM tutor_messages ORDER BY seq",
        r => (Id: r.GetString(0), Message: new TutorMessage(r.GetString(1), r.GetString(2), Time(r.GetString(3)))))
        .ToLookup(m => m.Id, m => m.Message);

    /// <summary>The attempts in which the tutor was asked.</summary>
    public HashSet<string> AttemptsWithTutor() => [.. Query("SELECT DISTINCT attempt_id FROM tutor_messages", r => r.GetString(0))];

    public TutorMessage[] TutorMessages(string attemptId) => Query(
        "SELECT role, content, at FROM tutor_messages WHERE attempt_id=$a ORDER BY seq",
        r => new TutorMessage(r.GetString(0), r.GetString(1), Time(r.GetString(2))), ("$a", attemptId)).ToArray();

    public void AddTutorMessage(string attemptId, TutorMessage message) => Execute(
        "INSERT INTO tutor_messages(attempt_id, role, content, at) VALUES($a,$r,$c,$t)",
        ("$a", attemptId), ("$r", message.Role), ("$c", message.Content), ("$t", Text(message.At)));

    public List<ChatSession> ChatSessions() => Query("SELECT id, title, updated_at FROM chat_sessions ORDER BY updated_at DESC",
        r => new ChatSession(r.GetString(0), r.GetString(1), Time(r.GetString(2))));

    public ChatSession? FindChatSession(string id) => ChatSessions().FirstOrDefault(s => s.Id == id);

    public void SaveChatSession(ChatSession s) => Execute(
        "INSERT INTO chat_sessions VALUES($id,$t,$u) ON CONFLICT(id) DO UPDATE SET title=$t, updated_at=$u",
        ("$id", s.Id), ("$t", s.Title), ("$u", Text(s.UpdatedAt)));

    /// <summary>Forgets the conversation. Exercises made in it stay.</summary>
    public void DeleteChatSession(string id) => Execute(
        "DELETE FROM chat_messages WHERE session_id=$id; DELETE FROM chat_sessions WHERE id=$id", ("$id", id));

    public List<StoredMessage> ChatMessages(string sessionId) => Query(
        "SELECT seq, role, content, image, draft_json, at FROM chat_messages WHERE session_id=$s ORDER BY seq",
        r => new StoredMessage(r.GetInt64(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), Time(r.GetString(5))),
        ("$s", sessionId));

    public void AddChatMessage(string sessionId, StoredMessage m) => Execute(
        "INSERT INTO chat_messages(session_id, role, content, image, draft_json, at) VALUES($s,$r,$c,$i,$d,$t)",
        ("$s", sessionId), ("$r", m.Role), ("$c", m.Content), ("$i", m.Image), ("$d", m.DraftJson), ("$t", Text(m.At)));

    public void SaveDraft(long seq, string draftJson) => Execute("UPDATE chat_messages SET draft_json=$d WHERE seq=$s", ("$d", draftJson), ("$s", seq));

    public void DeleteChatSessions() => Execute("DELETE FROM chat_messages; DELETE FROM chat_sessions");
}
