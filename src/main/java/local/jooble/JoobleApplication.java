package local.jooble;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class JoobleApplication {
    public static void main(String[] args) {
        SpringApplication.run(JoobleApplication.class, args);
    }
}
