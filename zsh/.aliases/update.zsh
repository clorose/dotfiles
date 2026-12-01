# ============================
# 🔄 업데이트 내역
# ============================
# update()(darwin.zsh / linux.zsh)가 업그레이드 전후로 호출하는 공통 헬퍼
# 전후 버전을 비교해 실제로 바뀐 것만 출력하고 ~/update-log/에 저장 (최근 10개 유지)

# @desc: 설치된 패키지 버전 스냅샷 — "종류<TAB>이름<TAB>버전" 한 줄씩
_update_snapshot() {
    local rest='{n=$1; $1=""; sub(/^ /,""); print s "\t" n "\t" $0}'
    if (( $+commands[brew] )); then
        brew list --formula --versions 2>/dev/null | awk -v s=brew "$rest"
        [[ "$OSTYPE" == darwin* ]] \
            && brew list --cask --versions 2>/dev/null | awk -v s=cask "$rest"
    fi
    # mas list: "  ID  앱 이름  (버전)" — 이름에 공백이 있을 수 있어 첫·끝 필드만 떼어냄
    # 같은 이름 앱이 여럿이면(예: Keynote 구·신버전) 구분되도록 이름 뒤에 ID를 붙임
    (( $+commands[mas] )) && mas list 2>/dev/null | awk '
        { id[NR]=$1; v[NR]=$NF; gsub(/[()]/,"",v[NR]); $1=""; $NF=""; gsub(/^ +| +$/,"")
          name[NR]=$0; cnt[$0]++ }
        END { for (i=1; i<=NR; i++)
                  print "mas\t" name[i] (cnt[name[i]] > 1 ? " [" id[i] "]" : "") "\t" v[i] }'
    # 전역 설정 기준 버전을 보려고 홈에서 조회
    (( $+commands[mise] )) && (cd ~ && mise current 2>/dev/null) | awk -v s=mise "$rest"
    (( $+commands[dpkg-query] )) && dpkg-query -W -f='apt\t${Package}\t${Version}\n' 2>/dev/null
}

# @desc: 스냅샷 전후 비교 → 바뀐 것만 터미널 출력 + 로그 파일 저장
# usage: _update_report "<업그레이드 전 _update_snapshot 출력>"
_update_report() {
    local before="$1"
    local log_dir="${UPDATE_LOG_DIR:-$HOME/update-log}"
    local log="$log_dir/$(date +%F_%H%M%S).log"
    local changes

    changes=$(awk -F'\t' '
        NR == FNR { old[$1 FS $2] = $3; next }
        {
            k = $1 FS $2
            if (!(k in old))       printf "%s\t%s\t(신규) %s\n", $1, $2, $3
            else if (old[k] != $3) printf "%s\t%s\t%s → %s\n", $1, $2, old[k], $3
            delete old[k]
        }
        END { for (k in old) { split(k, a, FS); printf "%s\t%s\t%s (삭제)\n", a[1], a[2], old[k] } }
    ' <(print -r -- "$before") <(_update_snapshot) | sort)

    mkdir -p "$log_dir"
    {
        print "# update $(date '+%F %T')"
        if [[ -z "$changes" ]]; then
            print "변경 없음"
        else
            print -r -- "$changes" \
                | awk -F'\t' '$1 != s { s = $1; printf "\n## %s\n", s } { printf "%-30s %s\n", $2, $3 }'
        fi
    } | tee "$log"
    print "\n📄 $log"

    # 최근 10개만 남기고 삭제 (om = 수정시각 최신순)
    local old_logs=("$log_dir"/*.log(Nom[11,-1]))
    if (( $#old_logs )); then rm -f -- "${old_logs[@]}"; fi
}
