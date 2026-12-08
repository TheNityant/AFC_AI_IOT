package com.afc.intelligence;

import java.time.Instant;
import java.util.Map;

public record Sample(long id, String deviceId, String bootId, long sequence,
                     Instant sampledAt, Instant ingestedAt, String source, Map<String,Object> payload) {}
