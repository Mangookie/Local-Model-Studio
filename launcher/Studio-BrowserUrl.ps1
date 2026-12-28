# Prefer the explicitly configured private HTTPS address for browser navigation.
# Health checks and controller requests still use the loopback address.
function Get-StudioRemoteUrl {
    param([Parameter(Mandatory)][string]$Root,[AllowEmptyString()][string]$Candidate)
    if(-not $PSBoundParameters.ContainsKey('Candidate')){
        $Candidate=$env:LOCAL_AI_REMOTE_URL
        $file=Join-Path $Root 'data\remote-url.txt'
        if(-not $Candidate -and (Test-Path -LiteralPath $file)){
            try{$Candidate=[IO.File]::ReadAllText($file).Trim()}catch{return ''}
        }
    }
    $uri=$null
    if($Candidate -and [Uri]::TryCreate($Candidate.Trim(),[UriKind]::Absolute,[ref]$uri) -and $uri.Scheme -eq 'https' -and $uri.Host -and !$uri.UserInfo -and !$uri.Query -and !$uri.Fragment){
        return $uri.AbsoluteUri
    }
    return ''
}
function Resolve-StudioBrowserUrl {
    param([Parameter(Mandatory)][string]$Root,[Parameter(Mandatory)][string]$LocalUrl)
    $remote=Get-StudioRemoteUrl -Root $Root
    if($remote){return $remote}
    return $LocalUrl
}