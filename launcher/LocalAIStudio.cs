using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace LocalAI.Launcher {
    public sealed class ServiceRow {
        public string name { get; set; }
        public string state { get; set; }
        public int port { get; set; }
        public int pid { get; set; }
    }

    internal static class Runtime {
        public static readonly string Root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".."));
        public const string Url = "http://127.0.0.1:8787";
        public static string RunScript(string script, string args) {
            var path = Path.Combine(Root, script);
            if (!File.Exists(path)) throw new IOException("Скрипт не найден: " + Path.GetFileName(path));
            using (var p = new Process()) {
                p.StartInfo = new ProcessStartInfo {
                    FileName = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
                    Arguments = "-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + path + "\"" + args,
                    WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true,
                    RedirectStandardOutput = true, RedirectStandardError = true,
                    StandardOutputEncoding = System.Text.Encoding.UTF8, StandardErrorEncoding = System.Text.Encoding.UTF8
                };
                if (!p.Start()) throw new IOException("Не удалось запустить управление сервером.");
                var stdout = p.StandardOutput.ReadToEndAsync();
                var stderr = p.StandardError.ReadToEndAsync();
                if (!p.WaitForExit(60000)) { throw new IOException("Сценарий ещё выполняется; обновите статус перед повторным действием."); }
                Task.WaitAll(stdout, stderr);
                if (p.ExitCode != 0) {
                    var detail = stderr.Result.Trim();
                    if (detail.Length > 240) detail = detail.Substring(0,240);
                    throw new IOException("Команда не завершена. " + detail);
                }
                return stdout.Result;
            }
        }
        public static ServiceRow[] Status() {
            string json = RunScript(@"launcher\Manage-LocalAI.ps1", " -Action Status").Trim();
            var data = new JavaScriptSerializer().Deserialize<ServiceRow[]>(json);
            if (data == null || data.Length != 3 || !data.Any(s=>s.name=="Studio") || !data.Any(s=>s.name=="Ollama") || !data.Any(s=>s.name=="ComfyUI")) throw new IOException("Некорректный ответ проверки.");
            return data;
        }
        public static bool Healthy() {
            try {
                var req = (HttpWebRequest)WebRequest.Create(Url + "/healthz");
                req.Timeout=1500; req.ReadWriteTimeout=1500; req.Proxy=null; req.AllowAutoRedirect=false;
                using(var response=(HttpWebResponse)req.GetResponse())
                using(var reader=new StreamReader(response.GetResponseStream())) {
                    if(response.StatusCode!=HttpStatusCode.OK) return false;
                    var obj=new JavaScriptSerializer().DeserializeObject(reader.ReadToEnd()) as System.Collections.Generic.Dictionary<string,object>;
                    return obj!=null && obj.ContainsKey("service") && obj.ContainsKey("status") && String.Equals(obj["service"] as string,"local-ai-studio") && String.Equals(obj["status"] as string,"ok");
                }
            } catch { return false; }
        }
        public static void Start() { RunScript(@"scripts\runtime\Start-LocalAI.ps1",""); }
        public static void Stop() { RunScript(@"launcher\Manage-LocalAI.ps1"," -Action Stop"); }
    }

    internal sealed class Dashboard : Form {
        static readonly Color Bg=Color.FromArgb(15,21,34), Card=Color.FromArgb(24,34,52), Edge=Color.FromArgb(45,59,80), TextColor=Color.FromArgb(235,242,252), Muted=Color.FromArgb(159,175,199), Accent=Color.FromArgb(88,174,226), Green=Color.FromArgb(72,218,162), Red=Color.FromArgb(248,135,143);
        readonly Label overall, detail, note, studioValue, ollamaValue, comfyValue;
        readonly Button start, stop, open, copy, refresh;
        readonly ToolStripMenuItem startTray, stopTray, openTray, refreshTray;
        readonly NotifyIcon tray;
        readonly System.Windows.Forms.Timer timer, clipboardTimer;
        bool busy, loading, exitRequested, cleanedUp;
        string copiedKey;
        ServiceRow[] services;
        Icon ownIcon;

        public Dashboard() {
            Text="Local AI Studio"; Name="LocalAIStudioLauncher"; ClientSize=new Size(592,418); StartPosition=FormStartPosition.CenterScreen;
            BackColor=Bg; ForeColor=TextColor; Font=new Font("Segoe UI", 10F); FormBorderStyle=FormBorderStyle.FixedSingle; MaximizeBox=false;
            AutoScaleMode=AutoScaleMode.Dpi; ownIcon=Icon.ExtractAssociatedIcon(Application.ExecutablePath); Icon=ownIcon;
            var brand=new PictureBox { Image=ownIcon.ToBitmap(), Location=new Point(24,22), Size=new Size(55,55), SizeMode=PictureBoxSizeMode.Zoom, AccessibleName="Иконка Local AI Studio" }; Controls.Add(brand);
            AddLabel("LOCAL AI",84,20,482,18,10,Accent,true);
            AddLabel("Studio · Центр управления",84,42,482,36,19,TextColor,true);
            overall=AddLabel("Проверяю состояние…",24,93,544,24,14,Muted,true);
            detail=AddLabel("Локальные движки · частный доступ",24,121,544,25,10,Muted,false);
            var card=new Panel{Location=new Point(24,155), Size=new Size(544,99), BackColor=Card, BorderStyle=BorderStyle.FixedSingle};
            Controls.Add(card);
            studioValue=ServiceCard(card,"Веб-сервер","8787",0);
            ollamaValue=ServiceCard(card,"Ollama · текст","11434",181);
            comfyValue=ServiceCard(card,"ComfyUI · медиа","8188",362);
            start=MakeButton("Запустить",24,272,168,40,Accent,Color.FromArgb(14,26,38)); start.Click+=async(s,e)=>await StartAsync();
            open=MakeButton("Открыть сайт",202,272,168,40,Card,TextColor); open.Click+=(s,e)=>OpenWebsite();
            stop=MakeButton("Остановить",380,272,188,40,Card,Red); stop.Click+=async(s,e)=>await StopAsync();
            copy=MakeButton("Копировать ключ",24,322,168,34,Card,TextColor); copy.Click+=(s,e)=>CopyKey();
            refresh=MakeButton("Обновить статус",202,322,168,34,Card,TextColor); refresh.Click+=async(s,e)=>await RefreshAsync(true);
            var hide=MakeButton("Свернуть в трей",380,322,188,34,Card,TextColor); hide.Click+=(s,e)=>Hide();
            note=AddLabel("Закрытие окна оставит сервер работать в фоне.",24,366,544,44,9,Muted,false);

            var menu=new ContextMenuStrip();
            menu.Items.Add(new ToolStripMenuItem("Показать управление",null,(s,e)=>ShowDashboard()));
            menu.Items.Add(new ToolStripSeparator());
            startTray=new ToolStripMenuItem("Запустить сервер",null,async(s,e)=>await StartAsync());
            openTray=new ToolStripMenuItem("Открыть сайт",null,(s,e)=>OpenWebsite());
            stopTray=new ToolStripMenuItem("Остановить сервер",null,async(s,e)=>await StopAsync());
            refreshTray=new ToolStripMenuItem("Обновить статус",null,async(s,e)=>await RefreshAsync(true));
            menu.Items.AddRange(new ToolStripItem[]{startTray,openTray,stopTray,refreshTray,new ToolStripSeparator(),
                new ToolStripMenuItem("Выйти из приложения (сервер не остановится)",null,(s,e)=>{if(!busy){exitRequested=true;Close();}})});
            tray=new NotifyIcon{Icon=ownIcon, Text="Local AI Studio", ContextMenuStrip=menu,Visible=true};
            tray.DoubleClick+=(s,e)=>ShowDashboard();
            timer=new System.Windows.Forms.Timer{Interval=12000}; timer.Tick+=async(s,e)=>await RefreshAsync(false); timer.Start();
            clipboardTimer=new System.Windows.Forms.Timer{Interval=45000}; clipboardTimer.Tick+=(s,e)=>ClearCopiedKey();
            Shown+=async(s,e)=>await RefreshAsync(true);
            FormClosing+=(s,e)=>{if(!exitRequested && e.CloseReason==CloseReason.UserClosing){e.Cancel=true;Hide();}};
            Resize+=(s,e)=>{if(WindowState==FormWindowState.Minimized)Hide();};
            UpdateButtons();
        }

        Label AddLabel(string text,int x,int y,int w,int h,float size,Color color,bool bold){
            var l=new Label{Text=text, Location=new Point(x,y), Size=new Size(w,h), Font=new Font("Segoe UI",size,bold?FontStyle.Bold:FontStyle.Regular), ForeColor=color, BackColor=Color.Transparent, AutoEllipsis=true};
            Controls.Add(l); return l;
        }
        Label ServiceCard(Panel panel,string name,string port,int x) {
            if(x>0)panel.Controls.Add(new Panel{BackColor=Edge,Location=new Point(x,14),Size=new Size(1,68)});
            var title=new Label{Text=name,Location=new Point(x+14,12),Size=new Size(165,21),ForeColor=TextColor,Font=new Font("Segoe UI",10F,FontStyle.Bold)};
            var val=new Label{Text="Проверка…",Location=new Point(x+14,38),Size=new Size(165,24),ForeColor=Muted,Font=new Font("Segoe UI",10F)};
            var p=new Label{Text="Порт "+port,Location=new Point(x+14,67),Size=new Size(165,18),ForeColor=Muted,Font=new Font("Segoe UI",8.5F)};
            panel.Controls.AddRange(new Control[]{title,val,p});
            return val;
        }
        Button MakeButton(string text,int x,int y,int w,int h,Color bg,Color fg){
            var b=new Button{Text=text,AccessibleName=text,Location=new Point(x,y),Size=new Size(w,h),FlatStyle=FlatStyle.Flat,BackColor=bg,ForeColor=fg,Font=new Font("Segoe UI",10F,FontStyle.Bold),Cursor=Cursors.Hand};
            b.FlatAppearance.BorderColor=Edge; b.FlatAppearance.MouseOverBackColor=Color.FromArgb(46,66,92);
            if(bg==Accent)b.FlatAppearance.MouseOverBackColor=Color.FromArgb(119,193,240);
            Controls.Add(b);return b;
        }
        bool IsOwned(string name){return services!=null && services.Any(s=>s.name==name && s.state=="owned");}
        bool IsForeign(){return services!=null && services.Any(s=>s.state=="foreign");}
        bool IsAnyOwned(){return services!=null && services.Any(s=>s.state=="owned");}
        void UpdateButtons() {
            bool ready=!busy&&!loading && services!=null;
            start.Enabled=startTray.Enabled=ready&&!IsForeign()&&services.Any(s=>s.state=="offline");
            stop.Enabled=stopTray.Enabled=ready&&IsAnyOwned()&&!IsForeign();
            open.Enabled=openTray.Enabled=!busy&&IsOwned("Studio");
            refresh.Enabled=refreshTray.Enabled=!busy&&!loading;
        }
        void PaintStatus(Label label,ServiceRow row) {
            label.Text=row.state=="owned"?"●  Запущен":row.state=="offline"?"○  Выключен":"!  Чужой процесс";
            label.ForeColor=row.state=="owned"?Green:row.state=="offline"?Muted:Red;
        }
        async Task RefreshAsync(bool force) {
            if(loading || (busy&&!force) || IsDisposed)return;
            loading=true;UpdateButtons();
            try {
                var result=await Task.Run(()=>Runtime.Status());
                bool healthy=result.Any(s=>s.name=="Studio"&&s.state=="owned") && await Task.Run(()=>Runtime.Healthy());
                if(IsDisposed)return;
                services=result;
                PaintStatus(studioValue,services.First(s=>s.name=="Studio"));
                PaintStatus(ollamaValue,services.First(s=>s.name=="Ollama"));
                PaintStatus(comfyValue,services.First(s=>s.name=="ComfyUI"));
                if(IsForeign()){
                    overall.Text="Порт занят другим процессом";overall.ForeColor=Red;
                    detail.Text="Управление заблокировано для безопасности.";
                } else if(IsOwned("Studio")){
                    overall.Text=healthy?"Studio работает":"Studio запущен";overall.ForeColor=Green;
                    detail.Text=healthy?"Локальный веб-сервис отвечает":"Процесс подтверждён; проверка API ещё не отвечает.";
                } else if(IsAnyOwned()){
                    overall.Text="Движки запущены частично";overall.ForeColor=Accent;
                    detail.Text="Нажмите «Запустить», чтобы запустить веб-сервер.";
                } else {overall.Text="Studio выключен";overall.ForeColor=Muted;detail.Text="Нажмите «Запустить», чтобы включить сервисы.";}
                tray.Text="Local AI Studio — "+(IsForeign()?"проверить":IsOwned("Studio")?"запущен":"выключен");
            } catch {
                if(IsDisposed)return;services=null;overall.Text="Не удалось проверить сервисы";overall.ForeColor=Red;
                detail.Text="Обновите статус; управление временно отключено.";
                foreach(var val in new[]{studioValue,ollamaValue,comfyValue}){val.Text="?  Не проверен";val.ForeColor=Muted;}
            } finally {loading=false;if(!IsDisposed)UpdateButtons();}
        }
        async Task StartAsync() {
            if(busy||loading||services==null||IsForeign())return;
            busy=true;UpdateButtons();overall.Text="Запуск сервисов…";overall.ForeColor=Accent;note.Text="Запуск занимает некоторое время. Существующие процессы не перезапускаются.";
            try { await Task.Run(()=>Runtime.Start()); note.Text="Команда запуска завершена. Проверяю состояние.";}
            catch(Exception ex){note.Text=ex.Message;}
            busy=false;await RefreshAsync(true);
        }
        async Task StopAsync() {
            if(busy||loading||services==null||IsForeign()||!IsAnyOwned())return;
            ShowDashboard();
            if(MessageBox.Show(this,"Остановить Local AI Studio и его локальные движки? Незавершённые AI-задачи будут прерваны. Модели и файлы не удаляются.","Остановка сервера",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            busy=true;UpdateButtons();overall.Text="Остановка проверенных сервисов…";overall.ForeColor=Accent;
            try {await Task.Run(()=>Runtime.Stop());note.Text="Локальные сервисы остановлены. Сохранённые данные не изменены.";}
            catch(Exception ex){note.Text=ex.Message;}
            busy=false;await RefreshAsync(true);
        }
        void OpenWebsite(){
            if(busy||!IsOwned("Studio"))return;
            try{Process.Start(new ProcessStartInfo(Runtime.Url){UseShellExecute=true});note.Text="Сайт открыт в браузере по локальному адресу.";}
            catch {note.Text="Не удалось открыть браузер.";}
        }
        void CopyKey() {
            try {
                string key=File.ReadAllText(Path.Combine(Runtime.Root,"data","access-token.txt")).Trim();
                if(String.IsNullOrEmpty(key))throw new IOException();
                Clipboard.SetText(key);copiedKey=key;clipboardTimer.Stop();clipboardTimer.Start();
                note.Text="Ключ скопирован по вашей команде. Очистка через 45 секунд, если он ещё в буфере.";
            } catch {note.Text="Не удалось скопировать локальный ключ.";}
        }
        void ClearCopiedKey(){
            clipboardTimer.Stop();
            try{if(copiedKey!=null && Clipboard.ContainsText() && Clipboard.GetText()==copiedKey)Clipboard.Clear();}catch {}
            copiedKey=null;
        }
        public void ShowDashboard(){if(IsDisposed)return;Show();WindowState=FormWindowState.Normal;Activate();BringToFront();}
        protected override void Dispose(bool disposing){
            if(disposing&&!cleanedUp){cleanedUp=true;timer.Stop();timer.Dispose();ClearCopiedKey();clipboardTimer.Dispose();tray.Visible=false;tray.Dispose();ownIcon.Dispose();}
            base.Dispose(disposing);
        }
    }

    internal static class Program {
        [STAThread]
        static int Main(string[] args) {
            if(args.Length==1 && args[0]=="--self-test") {
                try{
                    if(!File.Exists(Path.Combine(Runtime.Root,@"scripts\runtime\Start-LocalAI.ps1")))return 3;
                    using(var icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath)){if(icon==null)return 4;}
                    var state=Runtime.Status();
                    return state.Length==3?0:5;
                }catch{return 6;}
            }
            bool first;
            using(var mutex=new Mutex(true,@"Local\LocalAIStudio.Launcher.v1",out first))
            using(var launchEvent=new EventWaitHandle(false,EventResetMode.AutoReset,@"Local\LocalAIStudio.Launcher.Show.v1")){
                if(!first){launchEvent.Set();return 0;}
                Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
                using(var form=new Dashboard()){
                    form.Handle.ToInt64();
                    var wait=ThreadPool.RegisterWaitForSingleObject(launchEvent,(s,t)=>{try{if(!form.IsDisposed)form.BeginInvoke((Action)form.ShowDashboard);}catch{}},null,Timeout.Infinite,false);
                    Application.Run(form);wait.Unregister(null);
                }
            }
            return 0;
        }
    }
}