pipeline {
    agent any

    options {
        disableConcurrentBuilds()
    }

    triggers {
        pollSCM('H/5 * * * *')
    }

    environment {
        PATH = "C:\\Program Files\\nodejs;C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin;${env.PATH}"
        OVA_SONAR_REPORTS = 'C:\\Users\\forer\\Documents\\Politecnico Gran Colombiano Gustavo Forero\\OVA NEQUI\\SonarQube-Reportes'
    }

    stages {

        stage('Deployment Preflight') {
            steps {
                script {
                    def branch = env.BRANCH_NAME ?: env.GIT_BRANCH ?: ''
                    branch = branch.replaceFirst(/^(refs\/heads\/|refs\/remotes\/origin\/|origin\/)/, '')
                    if (!(branch in ['Integration', 'Laboratory', 'main'])) {
                        error "Rama no habilitada para despliegue: ${branch}"
                    }
                    if (!(env.GIT_COMMIT ==~ /[0-9a-f]{40}/)) {
                        error 'Jenkins no proporcionó un SHA de commit válido.'
                    }
                    env.OVA_BRANCH = branch
                    env.OVA_ENVIRONMENT = branch
                    def imageBranch = [Integration: 'integration', Laboratory: 'laboratory', main: 'main'][branch]
                    env.OVA_IMAGE = "ova-nequi:${imageBranch}-${env.GIT_COMMIT}"
                    env.OVA_SONAR_PROJECT = branch == 'main' ? 'OVA-Nequi' : "OVA-Nequi-${branch}"
                }
                bat 'node -e "if (Number(process.versions.node.split(\'.\')[0]) !== 24) { console.error(\'Node.js 24 is required\'); process.exit(1); }"'
            }
        }

        stage('Start SonarQube') {
            steps {
                script {
                    withSonarQubeEnv('SonarQube') {
                        if (!env.SONAR_HOST_URL?.trim()) {
                            error 'SonarQube no tiene una URL configurada en Jenkins.'
                        }
                        // Inicia sonarqube-db y sonarqube si están detenidos y espera (máximo 15 minutos)
                        // a que SonarQube responda UP. Nunca crea ni elimina contenedores, imágenes o volúmenes.
                        int started = bat(
                            returnStatus: true,
                            script: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\start-sonarqube.ps1 -ServerUrl "%SONAR_HOST_URL%"'
                        )
                        if (started != 0) {
                            error 'SonarQube no está disponible: no se pudo iniciar o no respondió UP dentro del tiempo máximo.'
                        }
                    }
                }
            }
        }

        stage('Install') {
            steps {
                bat 'npm ci'
            }
        }

        stage('Lint') {
            steps {
                bat 'npm run lint'
            }
        }

        stage('Test') {
            steps {
                bat 'npm test'
            }
        }

        stage('Test Deployment Scripts') {
            steps {
                bat 'powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = \'Stop\'; $r = Invoke-Pester -Script \'.\\scripts\\deploy-local-environment.Tests.ps1\', \'.\\scripts\\check-sonarqube-ready.Tests.ps1\', \'.\\scripts\\wait-for-sonarqube-task.Tests.ps1\', \'.\\scripts\\wait-for-github-actions.Tests.ps1\', \'.\\scripts\\export-sonarqube-report.Tests.ps1\', \'.\\scripts\\pause-sonarqube.Tests.ps1\', \'.\\scripts\\start-sonarqube.Tests.ps1\', \'.\\scripts\\sonarqube-lock.Tests.ps1\' -PassThru; if ($r.TotalCount -eq 0 -or $r.FailedCount -gt 0) { exit 1 }"'
            }
        }

        stage('SonarQube Analysis') {
            steps {
                script {
                    def scannerHome = tool 'SonarScanner'
                    withSonarQubeEnv('SonarQube') {
                        if (!env.SONAR_HOST_URL?.trim()) {
                            error 'SonarQube no tiene una URL configurada en Jenkins.'
                        }

                        int failures = 0
                        while (true) {
                            // SonarQube debe estar encendido y responder UP antes de cada análisis. El script lo
                            // inicia si está detenido y su espera está acotada: la pipeline nunca espera indefinidamente.
                            int ready = bat(
                                returnStatus: true,
                                script: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\start-sonarqube.ps1 -ServerUrl "%SONAR_HOST_URL%"'
                            )
                            if (ready != 0) {
                                error 'SonarQube no quedó disponible en 15 minutos; se detiene la pipeline para no esperar indefinidamente.'
                            }

                            bat 'if exist ".scannerwork\\report-task.txt" del /q ".scannerwork\\report-task.txt"'
                            int scannerStatus = bat(
                                returnStatus: true,
                                script: "\"${scannerHome}\\bin\\sonar-scanner.bat\" -Dsonar.projectKey=%OVA_SONAR_PROJECT% -Dsonar.projectName=%OVA_SONAR_PROJECT% -Dsonar.projectVersion=%BUILD_NUMBER%"
                            )
                            if (scannerStatus == 0) {
                                int taskStatus = bat(
                                    returnStatus: true,
                                    script: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\wait-for-sonarqube-task.ps1 -ServerUrl "%SONAR_HOST_URL%"'
                                )
                                if (taskStatus == 0) {
                                    break
                                }
                            }

                            int readyAfterFailure = bat(
                                returnStatus: true,
                                script: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\check-sonarqube-ready.ps1 -ServerUrl "%SONAR_HOST_URL%"'
                            )
                            if (readyAfterFailure != 0) {
                                echo 'SonarQube dejó de estar disponible durante el análisis; se esperará su recuperación.'
                                continue
                            }

                            failures++
                            if (failures >= 5) {
                                error 'El análisis SonarQube falló tras el intento inicial y cuatro reintentos; despliegue bloqueado.'
                            }
                            int delaySeconds = 15 * failures
                            echo "Reintentando el análisis SonarQube en ${delaySeconds} segundos (${failures}/4)."
                            sleep time: delaySeconds, unit: 'SECONDS'
                        }
                    }
                }
            }
        }

        stage('Quality Gate (informativo)') {
            steps {
                echo 'Consulta el Quality Gate en SonarQube. Jenkins no espera el webhook SonarQube -> Jenkins; el resultado no bloquea esta pipeline.'
            }
        }

        stage('Export SonarQube Report') {
            steps {
                script {
                    withSonarQubeEnv('SonarQube') {
                        int status = bat(
                            returnStatus: true,
                            script: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\export-sonarqube-report.ps1 -ServerUrl "%SONAR_HOST_URL%" -ProjectKey "%OVA_SONAR_PROJECT%" -Branch "%OVA_BRANCH%" -CommitSha "%GIT_COMMIT%" -OutputRoot "%OVA_SONAR_REPORTS%"'
                        )
                        if (status != 0) {
                            error 'La exportación de hallazgos SonarQube falló; el build se detiene aquí y la limpieza final apaga SonarQube si ningún otro trabajo lo usa.'
                        }
                    }
                }
            }
        }

        stage('Pause SonarQube') {
            steps {
                script {
                    // Verifica el export publicado antes de tocar los contenedores; si otro build
                    // necesita SonarQube espera hasta 10 minutos y si sigue ocupado omite la pausa.
                    int status = bat(
                        returnStatus: true,
                        script: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\pause-sonarqube.ps1 -ReportsRoot "%OVA_SONAR_REPORTS%" -Branch "%OVA_BRANCH%" -CommitSha "%GIT_COMMIT%"'
                    )
                    if (status != 0) {
                        error 'No fue posible pausar SonarQube de forma segura; se detiene el build antes del Docker build (post.always reanudará los servicios).'
                    }
                }
            }
        }

        stage('Build') {
            steps {
                bat 'npm run build'
            }
        }

        stage('Docker Compose Validation') {
            steps {
                bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker-compose.exe" -p ova-nequi config'
                // Cada ambiente vive detrás de un profile: se valida el archivo expandido de los tres.
                bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker-compose.exe" -p ova-nequi --profile main config --quiet'
                bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker-compose.exe" -p ova-nequi --profile integration config --quiet'
                bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker-compose.exe" -p ova-nequi --profile laboratory config --quiet'
            }
        }

        stage('Docker Build') {
            steps {
                bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker.exe" build --build-arg GIT_COMMIT=%GIT_COMMIT% --build-arg GIT_BRANCH=%OVA_BRANCH% --build-arg OVA_ENVIRONMENT=%OVA_ENVIRONMENT% -t "%OVA_IMAGE%" .'
            }
        }

        stage('Archive Artifacts') {
            steps {

                archiveArtifacts artifacts: 'www/**/*', fingerprint: true

                archiveArtifacts artifacts: 'coverage/**/*', fingerprint: true
            }
        }

        stage('Wait for GitHub Actions') {
            steps {
                bat 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\wait-for-github-actions.ps1 -CommitSha "%GIT_COMMIT%" -Branch "%OVA_BRANCH%"'
            }
        }

        stage('Deploy') {
            when {
                expression {
                    return currentBuild.currentResult == 'SUCCESS'
                }
            }
            steps {
                bat 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\deploy-local-environment.ps1 -CommitSha "%GIT_COMMIT%" -Branch "%OVA_BRANCH%"'
            }
        }
    }

    post {

        always {
            // SonarQube debe quedar apagado al terminar. Si otro trabajo de Jenkins todavía lo
            // usa, se deja encendido. Si esta comprobación falla, nada se bloquea: la siguiente
            // ejecución recupera SonarQube en la etapa Start SonarQube.
            echo 'Pipeline finalizado; se comprueba que SonarQube quede apagado.'
            script {
                int stopped = bat(
                    returnStatus: true,
                    script: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\pause-sonarqube.ps1 -ReportsRoot "%OVA_SONAR_REPORTS%" -Branch "%OVA_BRANCH%" -CommitSha "%GIT_COMMIT%" -FinalStop'
                )
                if (stopped != 0) {
                    if (currentBuild.currentResult == 'SUCCESS') {
                        currentBuild.result = 'UNSTABLE'
                    }
                    echo 'No se pudo confirmar el apagado de SonarQube; la siguiente ejecución intentará recuperarlo en la etapa Start SonarQube.'
                }
            }
        }

        success {
            echo 'Pipeline ejecutado correctamente'

            bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker.exe" images | findstr ova-nequi'
        }

        failure {
            echo 'Pipeline falló'
        }

        unstable {
            echo 'Pipeline inestable: revisar las etapas ejecutadas.'
        }
    }
}