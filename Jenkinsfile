pipeline {
    agent any

    triggers {
        pollSCM('H/5 * * * *')
    }

    tools {
        nodejs 'NodeJS-LTS'
    }

    environment {
        SONAR_ANALYSIS_SUCCESS = 'false'
    }

    stages {

        stage('Install') {
            steps {
                bat 'npm install'
            }
        }

        stage('Lint') {
            steps {
                bat 'npm run lint'
            }
        }

        stage('Test') {
            steps {
                bat 'npm test -- --watch=false --browsers=ChromeHeadless --code-coverage'
            }
        }

        stage('SonarQube Analysis') {
            steps {
                script {
                    def scannerHome = tool 'SonarScanner'
                    catchError(
                        buildResult: 'UNSTABLE',
                        stageResult: 'UNSTABLE',
                        catchInterruptions: false
                    ) {
                        int attempt = 0
                        retry(3) {
                            attempt++
                            if (attempt > 1) {
                                int delaySeconds = 15 * (attempt - 1)
                                echo "Reintentando SonarQube en ${delaySeconds} segundos (${attempt}/3)"
                                sleep time: delaySeconds, unit: 'SECONDS'
                            }

                            withSonarQubeEnv('SonarQube') {
                                bat "\"${scannerHome}\\bin\\sonar-scanner.bat\""
                            }
                        }
                        env.SONAR_ANALYSIS_SUCCESS = 'true'
                    }

                    if (env.SONAR_ANALYSIS_SUCCESS != 'true') {
                        echo 'No se pudo completar el análisis SonarQube tras 3 intentos; se continúa con validaciones, pero se omitirá Deploy.'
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
                bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker.exe" build -t ova-nequi:latest .'
            }
        }

        stage('Archive Artifacts') {
            steps {

                archiveArtifacts artifacts: 'www/**/*', fingerprint: true

                archiveArtifacts artifacts: 'coverage/**/*', fingerprint: true
            }
        }

        stage('Wait for GitHub Actions') {
            when {
                expression {
                    def branch = env.BRANCH_NAME ?: env.GIT_BRANCH ?: ''
                    return branch == 'main' ||
                        branch == 'origin/main' ||
                        branch == 'refs/heads/main' ||
                        branch == 'refs/remotes/origin/main'
                }
            }
            steps {
                bat 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\wait-for-github-actions.ps1 -CommitSha "%GIT_COMMIT%" -Branch "main"'
            }
        }

        stage('Deploy') {
            when {
                expression {
                    def branch = env.BRANCH_NAME ?: env.GIT_BRANCH ?: ''
                    def isMain = branch == 'main' ||
                        branch == 'origin/main' ||
                        branch == 'refs/heads/main' ||
                        branch == 'refs/remotes/origin/main'
                    return isMain && env.SONAR_ANALYSIS_SUCCESS == 'true'
                }
            }
            steps {
                bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker-compose.exe" -p ova-nequi up -d --no-build --force-recreate ova-nequi'
                bat 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\\verify-local-deployment.ps1'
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
            echo 'Pipeline inestable: revisar la etapa SonarQube. Deploy fue omitido si el análisis no se completó.'
        }
    }
}