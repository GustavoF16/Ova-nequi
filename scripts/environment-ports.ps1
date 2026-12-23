# Puerto local de cada ambiente de la aplicación.
# Única fuente de verdad para el despliegue (deploy-local-environment.ps1),
# la verificación (verify-local-deployment.ps1) y sus pruebas.
# docker-compose.yml y .github/workflows/ci.yml reflejan este mapa.
$EnvironmentPorts = [ordered]@{
    main        = 8080
    Integration = 8082
    Laboratory  = 8083
}
