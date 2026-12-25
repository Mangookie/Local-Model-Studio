using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

namespace StudioLocalSpellcheck {
 [ComImport, Guid("8e018a9d-2415-4677-bf08-794ea61f94bb"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface ISpellCheckerFactory {
  void get_SupportedLanguages(out IEnumString languages);
  void IsSupported([MarshalAs(UnmanagedType.LPWStr)] string language, [MarshalAs(UnmanagedType.Bool)] out bool supported);
  void CreateSpellChecker([MarshalAs(UnmanagedType.LPWStr)] string language, out ISpellChecker checker);
 }
 [ComImport, Guid("b6fd0b71-e2bc-4653-8d05-f197e412770b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface ISpellChecker {
  void get_LanguageTag([MarshalAs(UnmanagedType.LPWStr)] out string languageTag);
  void Check([MarshalAs(UnmanagedType.LPWStr)] string text, out IEnumSpellingError value);
  void Suggest([MarshalAs(UnmanagedType.LPWStr)] string word, out IEnumString suggestions);
 }
 [ComImport, Guid("803e3bd4-2828-4410-8290-418d1d73c762"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface IEnumSpellingError { [PreserveSig] int Next(out ISpellingError error); }
 [ComImport, Guid("b7c82d61-fbe8-4b47-9b27-6c0d2e0de0a3"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface ISpellingError {
  void get_StartIndex(out uint value);
  void get_Length(out uint value);
  void get_CorrectiveAction(out int action);
  void get_Replacement([MarshalAs(UnmanagedType.LPWStr)] out string replacement);
 }
 public sealed class Session : IDisposable {
   readonly Dictionary<string, ISpellChecker> checkers = new Dictionary<string, ISpellChecker>();
   public Session() {
     var factory=(ISpellCheckerFactory)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("7ab36653-1796-484b-bdfa-e74f1db7c1dc")));
     try {
       foreach(string lang in new[] {"ru","en"}) {
         string tag=lang=="ru"?"ru-RU":"en-US"; bool supported;
         factory.IsSupported(tag,out supported);
         if(supported) { ISpellChecker checker;factory.CreateSpellChecker(tag,out checker);checkers.Add(lang,checker); }
       }
     } finally { Release(factory); }
   }
   static void Release(object value) { if(value!=null && Marshal.IsComObject(value))Marshal.ReleaseComObject(value); }
   public string[] Languages() { var names=new List<string>(checkers.Keys);return names.ToArray(); }
   public string[] Check(string lang,string word) {
     ISpellChecker checker;
     if(!checkers.TryGetValue(lang,out checker) || String.IsNullOrEmpty(word) || word.Length>80)return null;
     IEnumSpellingError errors=null; ISpellingError error=null;
     try {
       checker.Check(word,out errors);
       if(errors.Next(out error)!=0 || error==null)return null;
     } finally { Release(error);Release(errors); }
     IEnumString values=null;
     try {
       checker.Suggest(word,out values);
       var suggestions=new List<string>(); string[] buffer=new string[1];
       if(values!=null)while(suggestions.Count<5 && values.Next(1,buffer,IntPtr.Zero)==0) {
         string s=buffer[0];
         if(!String.IsNullOrWhiteSpace(s) && s.Length<=80 && !suggestions.Contains(s)) suggestions.Add(s);
       }
       return suggestions.ToArray();
     } finally { Release(values); }
   }
   public void Dispose() { foreach(var checker in checkers.Values)Release(checker);checkers.Clear(); }
 }
}