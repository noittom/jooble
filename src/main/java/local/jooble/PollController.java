package local.jooble;

import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.ResponseEntity;
import java.util.Map;

@RestController
@RequestMapping("/api/polls")
public class PollController {
    private final PollStore store;
    public PollController(PollStore store) { this.store = store; }
    @PostMapping
    public PollStore.Poll create(@RequestBody PollStore.CreatePoll request) { return store.create(request); }
    @GetMapping("/{id}")
    public PollStore.Poll get(@PathVariable String id) { return store.get(id); }
    @PutMapping("/{id}/votes")
    public PollStore.Poll vote(@PathVariable String id, @RequestBody PollStore.SubmitVote request) {
        return store.vote(id, request);
    }
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> error(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("message", ex.getReason() == null ? "Request failed" : ex.getReason()));
    }
}
