import React from 'react';
import {Alert,ScrollView,Text,TouchableOpacity,View} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {Feather,Ionicons} from '@expo/vector-icons';
import {StyleSheet,useUnistyles} from 'react-native-unistyles';

const ADMIN_WEB_URL='https://app.yrdly.ng';
const destinations=[
 {title:'Daily Questions',description:'Create, edit, approve and pause neighbourhood questions.',route:'/(admin)/daily-questions',icon:'message-circle' as const},
 {title:'Daily Engagement Calendar',description:'Choose whether each Nigeria-local day features a Daily Prompt or a Daily Challenge.',webPath:'/admin/daily-engagement',icon:'calendar' as const},
 {title:'Daily Challenges',description:'Create challenges, manage rewards, publish and select winners.',route:'/(admin)/daily-challenges',icon:'award' as const},
 {title:'Challenge Performance',description:'Review participation, engagement and reward fulfilment.',route:'/(admin)/challenge-performance',icon:'bar-chart-2' as const},
 {title:'Safety Alert',description:'Publish an official safety alert to a neighbourhood.',route:'/(admin)/admin-create-alert',icon:'alert-triangle' as const},
 {title:'Account Deletion Requests',description:'Review user erasure requests and track verified completion.',route:'/(admin)/requests',icon:'trash-2' as const},
];
export default function AdminCentreScreen(){const router=useRouter();const {theme}=useUnistyles();
 const openWebTool=async(path:string)=>{try{await WebBrowser.openBrowserAsync(ADMIN_WEB_URL+path);}catch{Alert.alert('Unable to open admin tool','Please try again or open app.yrdly.ng in your browser.');}};
 return <SafeAreaView style={styles.root} edges={['top','bottom']}>
  <View style={styles.header}><TouchableOpacity onPress={()=>router.back()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Go back"><Ionicons name="chevron-back" size={20} color={theme.colors.TEXT_PRIMARY}/></TouchableOpacity><Text style={styles.headerTitle}>Admin Centre</Text><View style={{width:36}}/></View>
  <ScrollView contentContainerStyle={styles.content}>
   <View style={styles.intro}><View style={styles.shield}><Feather name="shield" size={19} color={theme.colors.ACTION}/></View><Text style={styles.title}>Community management</Text><Text style={styles.subtitle}>Manage YRDLY questions, challenges, giveaways and performance directly from your phone.</Text></View>
   <View style={styles.section}>{destinations.map((item,index)=><React.Fragment key={item.route??item.webPath}>{index>0&&<View style={styles.divider}/>}<TouchableOpacity style={styles.toolRow} onPress={()=>item.webPath?void openWebTool(item.webPath):router.push(item.route as any)} accessibilityRole="button" accessibilityLabel={item.title}><View style={styles.iconBox}><Feather name={item.icon} size={19} color={theme.colors.ACTION}/></View><View style={styles.toolCopy}><Text style={styles.toolTitle}>{item.title}</Text><Text style={styles.toolDescription}>{item.description}</Text></View><Feather name="chevron-right" size={18} color={theme.colors.LABEL}/></TouchableOpacity></React.Fragment>)}</View>
   <View style={styles.notice}><Text style={styles.noticeTitle}>Secure admin access</Text><Text style={styles.noticeText}>These tools use your existing YRDLY mobile session. Admin permissions are verified by the server for every operation.</Text></View>
  </ScrollView>
 </SafeAreaView>;
}
const styles=StyleSheet.create(theme=>({
 root:{flex:1,backgroundColor:theme.colors.DARK},
 header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:20,paddingBottom:12,borderBottomWidth:1,borderBottomColor:theme.colors.GLASS_BORDER},
 backButton:{width:36,height:36,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:theme.colors.SURFACE,borderWidth:1,borderColor:theme.colors.GLASS_BORDER},
 headerTitle:{fontFamily:'Outfit-Bold',fontSize:18,color:theme.colors.TEXT_PRIMARY},
 content:{padding:20,paddingBottom:44},intro:{alignItems:'flex-start',marginBottom:24},
 shield:{width:44,height:44,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:'rgba(130,219,126,0.1)',marginBottom:14},
 title:{fontFamily:'Outfit-Bold',fontSize:23,color:theme.colors.TEXT_PRIMARY},
 subtitle:{fontFamily:'Inter',fontSize:13,lineHeight:20,color:theme.colors.MUTED,marginTop:6},
 section:{backgroundColor:theme.colors.SURFACE_ALT,borderWidth:1,borderColor:theme.colors.GLASS_BORDER,borderRadius:22,overflow:'hidden'},
 toolRow:{flexDirection:'row',alignItems:'center',paddingHorizontal:16,paddingVertical:17},
 iconBox:{width:40,height:40,borderRadius:13,alignItems:'center',justifyContent:'center',backgroundColor:theme.colors.SURFACE,borderWidth:1,borderColor:theme.colors.GLASS_BORDER},
 toolCopy:{flex:1,paddingHorizontal:12},toolTitle:{fontFamily:'Inter-SemiBold',fontSize:14,color:theme.colors.TEXT_PRIMARY},
 toolDescription:{fontFamily:'Inter',fontSize:12,lineHeight:18,color:theme.colors.MUTED,marginTop:3},
 divider:{height:1,backgroundColor:theme.colors.GLASS_BORDER,marginLeft:68},
 notice:{marginTop:18,padding:15,borderRadius:17,borderWidth:1,borderColor:'rgba(130,219,126,0.2)',backgroundColor:'rgba(130,219,126,0.06)'},
 noticeTitle:{fontFamily:'Inter-SemiBold',fontSize:13,color:theme.colors.TEXT_PRIMARY},
 noticeText:{fontFamily:'Inter',fontSize:12,lineHeight:19,color:theme.colors.MUTED,marginTop:5},
}));