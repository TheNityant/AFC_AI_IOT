FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -B -DskipTests dependency:go-offline
COPY src ./src
RUN mvn -B package
FROM eclipse-temurin:21-jre
WORKDIR /app
RUN groupadd -r afc && useradd -r -g afc afc
COPY --from=build /app/target/intelligence-0.1.0-SNAPSHOT.jar /app/app.jar
USER afc
ENV SPRING_PROFILES_ACTIVE=live AFC_BIND_ADDRESS=0.0.0.0 PORT=10000
EXPOSE 10000
ENTRYPOINT ["java","-XX:MaxRAMPercentage=65.0","-jar","/app/app.jar"]
