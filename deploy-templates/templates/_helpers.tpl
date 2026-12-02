{{/*
Expand the name of the chart.
*/}}
{{- define "codemie-ui.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
We truncate at 63 chars because some Kubernetes name fields are limited to this (by the DNS naming spec).
If release name contains chart name it will be used as a full name.
*/}}
{{- define "codemie-ui.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Create chart name and version as used by the chart label.
*/}}
{{- define "codemie-ui.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "codemie-ui.labels" -}}
helm.sh/chart: {{ include "codemie-ui.chart" . }}
{{ include "codemie-ui.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{/*
Selector labels
*/}}
{{- define "codemie-ui.selectorLabels" -}}
app.kubernetes.io/name: {{ include "codemie-ui.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Create the name of the service account to use
*/}}
{{- define "codemie-ui.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "codemie-ui.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Return the appropriate apiVersion for ingress
*/}}
{{- define "codemie-ui.ingress.apiVersion" -}}
  {{- if and (.Capabilities.APIVersions.Has "networking.k8s.io/v1") (semverCompare ">= 1.19-0" .Capabilities.KubeVersion.Version) -}}
      {{- print "networking.k8s.io/v1" -}}
  {{- else if .Capabilities.APIVersions.Has "networking.k8s.io/v1beta1" -}}
    {{- print "networking.k8s.io/v1beta1" -}}
  {{- else -}}
    {{- print "extensions/v1beta1" -}}
  {{- end -}}
{{- end -}}

{{/*
Return if ingress is stable.
*/}}
{{- define "codemie-ui.ingress.isStable" -}}
  {{- eq (include "codemie-ui.ingress.apiVersion" .) "networking.k8s.io/v1" -}}
{{- end -}}

{{/*
Return if ingress supports ingressClassName.
*/}}
{{- define "codemie-ui.ingress.supportsIngressClassName" -}}
  {{- or (eq (include "codemie-ui.ingress.isStable" .) "true") (and (eq (include "codemie-ui.ingress.apiVersion" .) "networking.k8s.io/v1beta1") (semverCompare ">= 1.18-0" .Capabilities.KubeVersion.Version)) -}}
{{- end -}}

{{/*
Return if ingress supports pathType.
*/}}
{{- define "codemie-ui.ingress.supportsPathType" -}}
  {{- or (eq (include "codemie-ui.ingress.isStable" .) "true") (and (eq (include "codemie-ui.ingress.apiVersion" .) "networking.k8s.io/v1beta1") (semverCompare ">= 1.18-0" .Capabilities.KubeVersion.Version)) -}}
{{- end -}}

{{/*
Create a configmap name unique to each deployment
*/}}
{{- define "codemie-ui.configmapName" -}}
{{- printf "%s-configjs" (include "codemie-ui.fullname" .) -}}
{{- end -}}
{{/*
Shell command of the brand init container. Needs only sh, cat, test, tr and sed.
Writes config.js (chart copy, plus BRAND when brand-config.json exists and is not blank)
and brand.css (the css ConfigMap key, else the image default) into the emptyDir.
The content of brand-config.json is not checked here. It is written as a JavaScript string and
parsed with JSON.parse in the browser: a file that is not valid JSON gives BRAND null and one
console error, and the rest of config.js still runs.
*/}}
{{- define "codemie-ui.brandInitCommand" -}}
cat /brand/chart/config.js > /brand/runtime/config.js
if test -f /brand/config/brand-config.json; then
  brand="$(cat /brand/config/brand-config.json)"
  case "$brand" in
    *[![:space:]]*)
      brand="$(printf '%s' "$brand" | tr '\r\n' '  ' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
      printf '\nwindow._env_.BRAND = (function () { try { return JSON.parse("%s"); } catch (e) { console.error("brand-config.json is not valid JSON, the default brand is used"); return null; } })();\n' "$brand" >> /brand/runtime/config.js
      ;;
  esac
fi
if test -f /brand/css/brand.css; then
  cat /brand/css/brand.css > /brand/runtime/brand.css
else
  cat /usr/share/nginx/html/brand.css > /brand/runtime/brand.css
fi
{{- end -}}

{{/*
Create a configmap with default nginx server config
*/}}
{{- define "codemie-ui.configmapNginx" -}}
{{- printf "%s-nginx" (include "codemie-ui.fullname" .) -}}
{{- end -}}
