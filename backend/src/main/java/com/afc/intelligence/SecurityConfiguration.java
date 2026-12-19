package com.afc.intelligence;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.core.*;
import org.springframework.web.cors.*;
import java.util.List;
import jakarta.servlet.DispatcherType;

@Configuration
class SecurityConfiguration {
    static boolean guest(Jwt jwt) {
        return Boolean.TRUE.equals(jwt.getClaims().get("is_anonymous"));
    }


    @Bean
    UrlBasedCorsConfigurationSource corsConfigurationSource(@Value("${afc.origin}") String origin){
        CorsConfiguration c=new CorsConfiguration();c.setAllowedOrigins(List.of(origin));c.setAllowedMethods(List.of("GET","OPTIONS"));c.setAllowedHeaders(List.of("Authorization","Content-Type","Last-Event-ID"));
        UrlBasedCorsConfigurationSource s=new UrlBasedCorsConfigurationSource();s.registerCorsConfiguration("/api/**",c);return s;
    }
    @Bean @Profile("demo & !live")
    SecurityFilterChain demo(HttpSecurity h,UrlBasedCorsConfigurationSource corsConfigurationSource)throws Exception{
        return h.cors(c->c.configurationSource(corsConfigurationSource)).authorizeHttpRequests(a->a.dispatcherTypeMatchers(DispatcherType.ASYNC,DispatcherType.ERROR).permitAll().requestMatchers("/healthz").permitAll().requestMatchers("/api/v1/**").permitAll().anyRequest().denyAll()).build();
    }
    @Bean @Profile("live")
    JwtDecoder decoder(@Value("${afc.issuer}") String issuer,@Value("${afc.audience}") String audience){
        NimbusJwtDecoder d=NimbusJwtDecoder.withJwkSetUri(issuer+"/.well-known/jwks.json")
            .jwsAlgorithm(SignatureAlgorithm.RS256).jwsAlgorithm(SignatureAlgorithm.ES256).build();
        OAuth2TokenValidator<Jwt> aud=j->j.getAudience()!=null && j.getAudience().contains(audience)?OAuth2TokenValidatorResult.success():OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","Incorrect audience",null));
        d.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer),aud));return d;
    }
    @Bean @Profile("live")
    SecurityFilterChain live(HttpSecurity h, LiveSource source,UrlBasedCorsConfigurationSource corsConfigurationSource)throws Exception{
        return h.cors(c->c.configurationSource(corsConfigurationSource)).authorizeHttpRequests(a->a.dispatcherTypeMatchers(DispatcherType.ASYNC,DispatcherType.ERROR).permitAll().requestMatchers("/healthz").permitAll().requestMatchers("/api/v1/machines/**").authenticated().requestMatchers("/api/v1/**").access((auth,context)->{
            var authentication=auth.get();
            var principal=authentication==null?null:authentication.getPrincipal();
            return new org.springframework.security.authorization.AuthorizationDecision(principal instanceof Jwt jwt && !guest(jwt) && source.member(jwt.getSubject()));
        }).anyRequest().denyAll()).oauth2ResourceServer(o->o.jwt(j->{})).build();
    }
}
