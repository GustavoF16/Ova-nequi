# Puerto local de cada ambiente de la aplicación.
# Única fuente de verdad para el despliegue (deploy-local-environment.ps1),
# la verificación (verify-local-deployment.ps1) y sus pruebas.
# docker-compose.yml y .github/workflows/ci.yml reflejan este mapa.
$EnvironmentPorts = [ordered]@{
    main        = 8080
    Integration = 8082
    Laboratory  = 8083
}

# URL amigable por ambiente. Chrome resuelve los subdominios *.localhost a
# 127.0.0.1; PowerShell/.NET en Windows no, por eso los scripts de verificación
# comprueban 127.0.0.1:<puerto> y solo muestran esta URL.
$EnvironmentUrls = [ordered]@{
    main        = 'http://main.localhost:8080'
    Integration = 'http://integration.localhost:8082'
    Laboratory  = 'http://laboratory.localhost:8083'
}
