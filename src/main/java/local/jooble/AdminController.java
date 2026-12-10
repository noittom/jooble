package local.jooble;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ResponseBody;
import java.util.List;

@Controller
public class AdminController {
    private final PollStore store;

    public AdminController(PollStore store) { this.store = store; }

    @GetMapping({"/admin", "/admin/"})
    public String page() { return "forward:/admin.html"; }

    @GetMapping("/api/admin/polls")
    @ResponseBody
    public List<PollStore.PollSummary> polls() { return store.list(); }
}
