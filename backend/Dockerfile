# ---------- build ----------
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app

# This repo uses a non-standard Maven layout:
#   pom.xml at backend/
#   sources in backend/taskflow/
#   config in backend/resources/
#
# Dependencies are downloaded in their own layer, so a code-only change reuses the
# cached layer and rebuilds in a fraction of the time.
COPY pom.xml .
RUN mvn -B -q dependency:go-offline || true

COPY taskflow ./taskflow
COPY resources ./resources

RUN mvn -B -q -DskipTests package

# ---------- run ----------
FROM eclipse-temurin:17-jre
WORKDIR /app

COPY --from=build /app/target/taskflow-backend-0.0.1-SNAPSHOT.jar app.jar

# JVM settings for a small (512 MB) container:
#  - MaxRAMPercentage        size the heap from the container limit, leave room for metaspace/threads
#  - SerialGC                lowest memory and startup overhead for a 1-CPU instance
#  - TieredStopAtLevel=1     much faster warm-up (cold start) at the cost of some peak speed
#  - Xss512k                 smaller thread stacks -> more headroom for Tomcat threads
#  - ExitOnOutOfMemoryError  let Render restart the service instead of limping along
# Override at runtime with the JAVA_OPTS environment variable on Render if needed.
ENV JAVA_OPTS="-XX:MaxRAMPercentage=70 -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Xss512k -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/urandom"

# Render injects PORT (usually 10000). Spring Boot must listen on it.
# "exec" makes java PID 1 so Render's SIGTERM triggers a graceful shutdown.
CMD ["sh", "-c", "exec java $JAVA_OPTS -jar app.jar --server.port=${PORT:-8080}"]
