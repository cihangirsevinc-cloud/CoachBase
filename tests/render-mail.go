// Offline contract test for the hosted email template format.
package main

import (
    "bytes"
    "fmt"
    "html/template"
    "os"
    "strings"
)

func render(file string, data map[string]any) string {
    raw, err := os.ReadFile(file)
    if err != nil { panic(err) }
    tpl := template.Must(template.New(file).Parse(string(raw)))
    var out bytes.Buffer
    if err := tpl.Execute(&out, data); err != nil { panic(err) }
    return out.String()
}

func main() {
    headings := map[string][]string{
        "invite": {"Willkommen bei Squad2Turf!", "Welcome to Squad2Turf!", "Squad2Turf’e hoş geldin!"},
        "recovery": {"Passwort zurücksetzen", "Reset your password", "Şifreni sıfırla"},
        "confirmation": {"E-Mail-Adresse bestätigen", "Confirm your email address", "E-posta adresini doğrula"},
        "password_changed_notification": {"Passwort geändert", "Password changed", "Şifren değiştirildi"},
    }
    n := 0
    for name, labels := range headings {
        for i, value := range []any{"de", "en", "tr", nil, "<b>bad</b>", []string{"en"}} {
            index := i
            if i > 2 { index = 0 }
            lang := []string{"de","en","tr"}[index]
            data := map[string]any{"TokenHash":"example_only", "ConfirmationURL":"https://example.invalid/confirm"}
            if value != nil { data["Data"] = map[string]any{"coachbase_language":value} }
            subject := render(name+".subject.txt",data)
            body := render(name+".html",data)
            if !strings.Contains(body, "<html lang=\""+lang+"\">") ||
                !strings.Contains(body, "<title>"+subject+"</title>") ||
                !strings.Contains(body, ">"+labels[index]+"</h1>") ||
                strings.Contains(body, "ZgotmplZ") || strings.Contains(body, "bad") ||
                strings.Contains(body, "{{") || !strings.Contains(subject, "Squad2Turf") {
                panic(name+" "+lang+": "+body)
            }
            if (name=="invite" || name=="recovery") && !strings.Contains(body,"?mail="+name+"#token_hash=example_only\"") {
                panic("invalid confirmation link")
            }
            n++
        }
    }
    fmt.Println(n, "verified")
}
