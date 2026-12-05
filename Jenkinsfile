pipeline {
    agent any

    triggers {
        pollSCM('H/5 * * * *')
    }

    tools {
        nodejs 'NodeJS-LTS'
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
                    def scannerHome = tool 'instalaciones de SonarQube Scanner'
                    withSonarQubeEnv('SonarQube') {
                        bat "\"${scannerHome}\\bin\\sonar-scanner.bat\""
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
                bat '"C:\\Users\\forer\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin\\docker-compose.exe" config'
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
    }
}