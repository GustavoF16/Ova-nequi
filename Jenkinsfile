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
                    def imageBranch = [Integration: 'integration', Laboratory: 'laboratory', main: 'main'][branch]
                    env.OVA_IMAGE = "ova-nequi:${imageBranch}-${env.GIT_COMMIT}"
                    env.OVA_SONAR_PROJECT = branch == 'main' ? 'OVA-Nequi' : "OVA-Nequi-${branch}"
                }
                bat 'node -e "if (Number(process.versions.node.split(\'.\')[0]) !== 24) { console.error(\'Node.js 24 is required\'); process.exit(1); }"'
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
                bat 'powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = \'Stop\'; $r = Invoke-Pester -Script \'.\\scripts\\deploy-local-environment.Tests.ps1\', \'.\\scripts\\check-sonarqube-ready.Tests.ps1\', \'.\\scripts\\wait-for-sonarqube-task.Tests.ps1\', \'.\\scripts\\wait-for-github-actions.Tests.ps1\' -PassThru; if ($r.TotalCount -eq 0 -or $r.FailedCount -gt 0) { exit 1 }"'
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
                            waitUntil(initialRecurrencePeriod: 30000) {
                                int ready = bat(
                                    returnStatus: true,
                                    script: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\check-sonarqube-ready.ps1 -ServerUrl "%SONAR_HOST_URL%"'
                                )
                                if (ready != 0) {
                                    echo 'SonarQube no está disponible; se espera su recuperación antes de analizar o desplegar.'
                                }
                                return ready == 0
                            }

                            bat 'if exist ".scannerwork\\report-task.txt" del /q ".scannerwork\\report-task.txt"'
                            int scannerStatus = bat(
                                returnStatus: true,
                                script: "\"${scannerHome}\\bin\\sonar-scanner.bat\" -Dsonar.projectKey=%OVA_SONAR_PROJECT% -Dsonar.projectName=%OVA_SONAR_PROJECT%"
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

        stage('Build') {
            steps {
                bat 'npm run build'
            }
        }

        stage('Docker Compose Validation') {
            steps {
                bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker-compose.exe" -p ova-nequi config'
            }
        }

        stage('Docker Build') {
            steps {
                bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker.exe" build -t "%OVA_IMAGE%" .'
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
            echo 'Pipeline finalizado'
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