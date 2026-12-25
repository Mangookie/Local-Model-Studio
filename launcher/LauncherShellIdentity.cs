using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

namespace LocalAIStudio {
    // Official Windows Shell property-store APIs. No executable, registry or policy changes.
    public static class ShellIdentity {
        public const string AppId = "Cookie.LocalAIStudio";
        private static readonly Guid ModelKey = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");
        private static readonly Guid StoreIID = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");
        private static readonly Guid ShellLinkCLSID = new Guid("00021401-0000-0000-C000-000000000046");

        [StructLayout(LayoutKind.Sequential, Pack=4)]
        private struct PropertyKey {
            public Guid FormatId;
            public uint PropertyId;
            public PropertyKey(Guid formatId, uint id) { FormatId=formatId; PropertyId=id; }
        }

        // PROPVARIANT string union. This layout supports native x86/x64 structure size.
        [StructLayout(LayoutKind.Sequential)]
        private struct PropVariant {
            public ushort VariantType, Reserved1, Reserved2, Reserved3;
            public IntPtr Pointer;
            public IntPtr Extra;
            public static PropVariant StringValue(string value) {
                var v=new PropVariant(); v.VariantType=31; v.Pointer=Marshal.StringToCoTaskMemUni(value); return v;
            }
        }

        [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IPropertyStore {
            [PreserveSig] int GetCount(out uint count);
            [PreserveSig] int GetAt(uint index, out PropertyKey key);
            [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
            [PreserveSig] int SetValue(ref PropertyKey key, ref PropVariant value);
            [PreserveSig] int Commit();
        }

        [DllImport("shell32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
        private static extern int SetCurrentProcessExplicitAppUserModelID(string appId);
        [DllImport("shell32.dll", ExactSpelling=true)]
        private static extern int GetCurrentProcessExplicitAppUserModelID(out IntPtr appId);
        [DllImport("shell32.dll", ExactSpelling=true)]
        private static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore store);
        [DllImport("ole32.dll", ExactSpelling=true)]
        private static extern int PropVariantClear(ref PropVariant value);
        [DllImport("shell32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
        private static extern void SHChangeNotify(int eventId, uint flags, [MarshalAs(UnmanagedType.LPWStr)] string item1, IntPtr item2);

        private static void Check(int hr) { if(hr<0)Marshal.ThrowExceptionForHR(hr); }
        private static void Set(IPropertyStore store,uint id,string text) {
            var key=new PropertyKey(ModelKey,id); var value=PropVariant.StringValue(text);
            try { Check(store.SetValue(ref key,ref value)); }
            finally { PropVariantClear(ref value); }
        }
        private static string Get(IPropertyStore store,uint id) {
            var key=new PropertyKey(ModelKey,id);PropVariant value;
            Check(store.GetValue(ref key,out value));
            try { return value.VariantType==31 && value.Pointer!=IntPtr.Zero ? Marshal.PtrToStringUni(value.Pointer) : null; }
            finally { PropVariantClear(ref value); }
        }

        public static string SetProcessIdentity() {
            Check(SetCurrentProcessExplicitAppUserModelID(AppId));
            IntPtr ptr=IntPtr.Zero;
            Check(GetCurrentProcessExplicitAppUserModelID(out ptr));
            try { var actual=Marshal.PtrToStringUni(ptr); if(actual!=AppId)throw new InvalidOperationException("Shell app identity read-back mismatch");return actual; }
            finally { if(ptr!=IntPtr.Zero)Marshal.FreeCoTaskMem(ptr); }
        }

        public static void SetWindowIdentity(IntPtr hwnd,string relaunchCommand,string iconPath) {
            if(hwnd==IntPtr.Zero)throw new ArgumentException("Window handle not created");
            Guid iid=StoreIID;IPropertyStore store;
            Check(SHGetPropertyStoreForWindow(hwnd,ref iid,out store));
            try {
                // Set relaunch metadata before overriding the window's explicit AppUserModelID.
                Set(store,2,relaunchCommand);
                Set(store,3,iconPath+",0");
                Set(store,4,"Local AI Studio");
                Set(store,5,AppId);
                if(Get(store,5)!=AppId || Get(store,2)!=relaunchCommand || Get(store,3)!=iconPath+",0")
                    throw new InvalidOperationException("Window identity read-back mismatch");
            } finally { Marshal.ReleaseComObject(store); }
        }

        public static string[] ReadWindowIdentity(IntPtr hwnd) {
            Guid iid=StoreIID;IPropertyStore store;
            Check(SHGetPropertyStoreForWindow(hwnd,ref iid,out store));
            try { return new []{Get(store,5),Get(store,2),Get(store,3),Get(store,4)}; }
            finally { Marshal.ReleaseComObject(store); }
        }

        public static string ReadShortcutIdentity(string path) {
            object link=Activator.CreateInstance(Type.GetTypeFromCLSID(ShellLinkCLSID));
            try {
                var persist=(IPersistFile)link;persist.Load(path,0);
                return Get((IPropertyStore)link,5);
            } finally { Marshal.FinalReleaseComObject(link); }
        }

        public static void SetShortcutIdentity(string path) {
            object link=Activator.CreateInstance(Type.GetTypeFromCLSID(ShellLinkCLSID));
            try {
                var persist=(IPersistFile)link;persist.Load(path,2);
                var store=(IPropertyStore)link;Set(store,5,AppId);Check(store.Commit());persist.Save(path,true);
            } finally { Marshal.FinalReleaseComObject(link); }
            if(ReadShortcutIdentity(path)!=AppId)throw new InvalidOperationException("Shortcut identity read-back mismatch");
            // SHCNE_UPDATEITEM, SHCNF_PATHW|SHCNF_FLUSH: notify only this changed .lnk.
            SHChangeNotify(0x00002000,0x1005,path,IntPtr.Zero);
        }
    }
}