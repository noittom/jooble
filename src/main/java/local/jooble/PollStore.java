package local.jooble;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.file.*;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;

@Service
public class PollStore {
    public record Slot(String start, String end) {}
    public record Vote(String name, List<String> answers, long revision) {}
    public record Poll(String id, String title, String description, String zone,
                       List<Slot> slots, Map<String, Vote> votes, String createdAt) {}
    public record PollSummary(String id, String title, String createdAt, int voters) {}
    public record CreatePoll(String title, String description, List<Slot> slots) {}
    public record SubmitVote(String name, List<String> answers, Long expectedRevision) {}

    private static final Logger log = LoggerFactory.getLogger(PollStore.class);
    private final Map<String, Poll> polls = new LinkedHashMap<>();
    private final JsonMapper mapper = JsonMapper.builder().build();
    private final Path directory;
    private final FileChannel lockChannel;
    private final FileLock processLock;
    private String nextId = "aaaa";
    private static final String ZONE = "Europe/Zurich";
    private final Set<String> dirtyPolls = new LinkedHashSet<>();

    public PollStore(@Value("${jooble.data-dir}") String location) throws IOException {
        directory = Path.of(location).toAbsolutePath().normalize();
        Files.createDirectories(directory);
        lockChannel = FileChannel.open(directory.resolve(".jooble.lock"),
                StandardOpenOption.CREATE, StandardOpenOption.WRITE);
        processLock = lockChannel.tryLock();
        if (processLock == null) {
            lockChannel.close();
            throw new IOException("The data directory is already used by another instance: " + directory);
        }
        try (DirectoryStream<Path> files = Files.newDirectoryStream(directory, "*.json")) {
            for (Path file : files) {
                if (file.getFileName().toString().equals("polls.json")) {
                    log.warn("Ignoring legacy polls.json; automatic migration is disabled");
                    continue;
                }
                Poll p = mapper.readValue(Files.readString(file), Poll.class);
                if (p.id() == null || !p.id().matches("[a-zA-Z0-9-]+")
                        || !file.getFileName().toString().equals(p.id() + ".json")
                        || p.votes() == null || p.slots() == null || polls.containsKey(p.id()))
                    throw new IOException("Invalid poll file: " + file);
                polls.put(p.id(), new Poll(p.id(), p.title(), p.description(), ZONE,
                        List.copyOf(p.slots()), new LinkedHashMap<>(p.votes()), p.createdAt()));
                if (!ZONE.equals(p.zone())) dirtyPolls.add(p.id());
            }
        } catch (Exception ex) {
            processLock.release();
            lockChannel.close();
            throw new IOException("Cannot load polls. Original files preserved in: " + directory, ex);
        }
        log.info("Loaded {} polls. Directory: {}", polls.size(), directory);
    }

    public synchronized Poll create(CreatePoll request) {
        if (request == null) throw bad("Poll data is required");
        String title = text(request.title(), 160, true);
        String description = text(request.description(), 2000, false);
        if (request.slots() == null || request.slots().isEmpty() || request.slots().size() > 100)
            throw bad("Select between 1 and 100 time options");
        Set<Slot> unique = new HashSet<>();
        for (Slot slot : request.slots()) {
            try {
                var start = LocalDateTime.parse(slot.start());
                var end = LocalDateTime.parse(slot.end());
                if (!end.isAfter(start) || !unique.add(slot)
                        || start.getMinute() % 30 != 0 || end.getMinute() % 30 != 0
                        || start.getSecond() != 0 || end.getSecond() != 0
                        || start.getNano() != 0 || end.getNano() != 0
                        || start.getHour() < 8 || start.getHour() >= 20
                        || end.getHour() > 20 || (end.getHour() == 20 && end.getMinute() != 0)
                        || !end.toLocalDate().equals(start.toLocalDate())
                        || !(end.toLocalDate().equals(start.toLocalDate())
                             || end.equals(start.toLocalDate().plusDays(1).atStartOfDay()))
                        || ZoneId.of(ZONE).getRules().getValidOffsets(start).isEmpty()
                        || ZoneId.of(ZONE).getRules().getValidOffsets(end).isEmpty())
                    throw new IllegalArgumentException();
                for (Slot other : unique) {
                    if (other != slot && start.isBefore(LocalDateTime.parse(other.end()))
                            && end.isAfter(LocalDateTime.parse(other.start()))) throw new IllegalArgumentException();
                }
            } catch (Exception ex) { throw bad("Select non-overlapping times between 08:00 and 20:00 in 30-minute steps (Zurich time)"); }
        }
        String id = allocateId();
        Poll poll = new Poll(id, title, description, ZONE, List.copyOf(request.slots()), new LinkedHashMap<>(), Instant.now().toString());
        polls.put(id, poll);
        dirtyPolls.add(id);
        return snapshot(poll);
    }

    public synchronized Poll get(String id) { return snapshot(find(id)); }

    public synchronized List<PollSummary> list() {
        return polls.values().stream()
                .map(p -> new PollSummary(p.id(), p.title(), p.createdAt(), p.votes().size()))
                .sorted(Comparator.comparing(PollSummary::createdAt,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
    }

    public synchronized Poll vote(String id, SubmitVote request) {
        Poll poll = find(id);
        if (request == null) throw bad("Vote data is required");
        String name = text(request.name(), 80, true);
        String key = Normalizer.normalize(name, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        if (request.answers() == null || request.answers().size() != poll.slots().size()
                || request.answers().stream().anyMatch(a -> !Set.of("YES", "NO", "MAYBE").contains(a == null ? "" : a)))
            throw bad("Choose Yes, No or Maybe for every option");
        Vote previous = poll.votes().get(key);
        long current = previous == null ? 0 : previous.revision();
        if (request.expectedRevision() == null || request.expectedRevision() != current)
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This name has a newer response. Review the saved response before submitting again.");
        poll.votes().put(key, new Vote(name, List.copyOf(request.answers()), current + 1));
        dirtyPolls.add(id);
        return snapshot(poll);
    }

    private String allocateId() {
        while (polls.containsKey(nextId)) nextId = incrementId(nextId);
        String id = nextId;
        nextId = incrementId(nextId);
        return id;
    }

    private static String incrementId(String id) {
        char[] letters = id.toCharArray();
        for (int i = letters.length - 1; i >= 0; i--) {
            if (letters[i] < 'z') {
                letters[i]++;
                return new String(letters);
            }
            letters[i] = 'a';
        }
        return "a".repeat(letters.length + 1);
    }

    private Poll find(String id) {
        Poll p = polls.get(id);
        if (p == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Poll not found");
        return p;
    }
    private Poll snapshot(Poll p) {
        return new Poll(p.id(), p.title(), p.description(), p.zone(), p.slots(),
                Collections.unmodifiableMap(new LinkedHashMap<>(p.votes())), p.createdAt());
    }
    private static String text(String input, int max, boolean required) {
        String value = input == null ? "" : input.strip().replaceAll("\\s+", " ");
        if ((required && value.isEmpty()) || value.length() > max) throw bad("Check required fields and text length");
        return value;
    }
    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    // One monitor protects memory, snapshots and writes, preventing stale snapshots.
    @Scheduled(fixedDelay = 60000, initialDelay = 60000)
    public synchronized void savePeriodically() {
        try { save(); } catch (Exception ex) { log.error("Cannot save polls; retrying in one minute", ex); }
    }

    private void save() throws IOException {
        IOException failures = null;
        Iterator<String> pending = dirtyPolls.iterator();
        while (pending.hasNext()) {
            String id = pending.next();
            try {
                Path file = directory.resolve(id + ".json");
                Path temp = directory.resolve(id + ".json.tmp");
                byte[] bytes = mapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(polls.get(id));
                try (FileChannel output = FileChannel.open(temp, StandardOpenOption.CREATE,
                        StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE)) {
                    var buffer = java.nio.ByteBuffer.wrap(bytes);
                    while (buffer.hasRemaining()) output.write(buffer);
                    output.force(true);
                }
                Files.move(temp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                pending.remove();
                log.info("Saved poll {}", id);
            } catch (Exception ex) {
                if (failures == null) failures = new IOException("Some polls could not be saved");
                failures.addSuppressed(new IOException("Cannot save poll " + id, ex));
            }
        }
        if (failures != null) throw failures;
    }

    @PreDestroy
    public synchronized void shutdown() {
        try { save(); } catch (Exception ex) { log.error("Final poll save FAILED", ex); }
        finally {
            try { processLock.release(); lockChannel.close(); }
            catch (IOException ex) { log.error("Cannot release data file lock", ex); }
        }
    }
}
