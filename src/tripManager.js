import { supabase } from './supabase'

export class TripManager {
  constructor() {
    this.tripId = null
    this.tripName = ''
    this.members = []
    this.expenses = []
  }

  async getAllTrips() {
    if (supabase) {
      const { data, error } = await supabase
        .from('trips')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    } else {
      const history = localStorage.getItem('trip-history')
      return history ? JSON.parse(history) : []
    }
  }

  async loadTrip(tripId) {
    if (!supabase) return this.loadFromLocal(tripId)
    
    const { data: trip, error: tripError } = await supabase
      .from('trips')
      .select('*')
      .eq('id', tripId)
      .single()

    if (tripError) throw tripError

    const { data: members, error: membersError } = await supabase
      .from('members')
      .select('*')
      .eq('trip_id', tripId)

    if (membersError) throw membersError

    const { data: expenses, error: expensesError } = await supabase
      .from('expense_groups')
      .select('*')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: false })

    if (expensesError) throw expensesError

    this.tripId = trip.id
    this.tripName = trip.name
    this.members = members
    this.expenses = expenses // This now holds expense_groups
    return this
  }

  async createTrip(name) {
    if (!supabase) return this.createLocalTrip(name)

    const { data, error } = await supabase
      .from('trips')
      .insert([{ name }])
      .select()
      .single()

    if (error) throw error
    this.tripId = data.id
    this.tripName = data.name
    return data
  }

  async deleteTrip(tripId) {
    if (supabase) {
      // 1. Lấy tất cả các nhóm chi tiêu để thu thập URL ảnh hóa đơn cần xóa
      const { data: expenses, error: expensesError } = await supabase
        .from('expense_groups')
        .select('items')
        .eq('trip_id', tripId)

      if (!expensesError && expenses) {
        const urls = []
        expenses.forEach(group => {
          if (group.items) {
            group.items.forEach(item => {
              if (item.receipt_url) urls.push(item.receipt_url)
            })
          }
        })
        if (urls.length > 0) {
          await this.deleteReceipts(urls)
        }
      }

      // 2. Xóa bản ghi chuyến đi (Cascade xóa members và expense_groups)
      const { error } = await supabase
        .from('trips')
        .delete()
        .eq('id', tripId)

      if (error) throw error

      if (this.tripId === tripId) {
        this.tripId = null
        this.tripName = ''
        this.members = []
        this.expenses = []
      }
    } else {
      // Hỗ trợ chế độ Local fallback
      localStorage.removeItem(`trip-data-${tripId}`)

      const history = this.getLocalHistory()
      const updatedHistory = history.filter(t => t.id !== tripId)
      localStorage.setItem('trip-history', JSON.stringify(updatedHistory))

      if (this.tripId === tripId) {
        this.tripId = null
        this.tripName = ''
        this.members = []
        this.expenses = []
      }
    }
  }

  async addMember(name) {
    if (!supabase) return this.addLocalMember(name)

    const { data, error } = await supabase
      .from('members')
      .insert([{ trip_id: this.tripId, name }])
      .select()
      .single()

    if (error) throw error
    this.members.push(data)
    return data
  }

  // CRUD for Members
  async updateMember(id, name) {
    if (supabase) {
      const { data, error } = await supabase
        .from('members')
        .update({ name })
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      const idx = this.members.findIndex(m => m.id === id)
      if (idx !== -1) this.members[idx] = data
      return data
    } else {
      const idx = this.members.findIndex(m => m.id === id)
      if (idx !== -1) {
        this.members[idx].name = name
        this.saveToLocal()
      }
    }
  }

  async deleteMember(id) {
    if (supabase) {
      const { error } = await supabase.from('members').delete().eq('id', id)
      if (error) throw error
      this.members = this.members.filter(m => m.id !== id)
      // Note: CASCADE should handle expense_groups, but let's update local state
      this.expenses = this.expenses.filter(e => e.payer_id !== id)
    } else {
      this.members = this.members.filter(m => m.id !== id)
      this.expenses = this.expenses.filter(e => e.payer_id !== id)
      this.saveToLocal()
    }
  }

  // CRUD for Grouped Expenses
  async addExpenseGroup(name, payer_id, items) {
    const total_amount = items.reduce((sum, item) => sum + parseFloat(item.amount), 0)
    if (supabase) {
      const { data, error } = await supabase
        .from('expense_groups')
        .insert([{ trip_id: this.tripId, name, payer_id, items, total_amount }])
        .select()
        .single()
      if (error) throw error
      this.expenses.push(data)
      return data
    } else {
      const expense = { 
        id: 'eg-' + Date.now(), 
        trip_id: this.tripId, 
        name, 
        payer_id, 
        items, 
        total_amount,
        created_at: new Date().toISOString() 
      }
      this.expenses.push(expense)
      this.saveToLocal()
      return expense
    }
  }

  async updateExpenseGroup(id, name, payer_id, items) {
    const total_amount = items.reduce((sum, item) => sum + parseFloat(item.amount), 0)
    if (supabase) {
      // Xóa file ảnh các mục lẻ bị user click ✕ (remove) khỏi lưới
      const group = this.expenses.find(g => g.id === id)
      if (group && group.items) {
        const oldUrls = group.items.map(i => i.receipt_url).filter(Boolean)
        const newUrls = items.map(i => i.receipt_url).filter(Boolean)
        const urlsToDelete = oldUrls.filter(u => !newUrls.includes(u))
        await this.deleteReceipts(urlsToDelete)
      }

      const { data, error } = await supabase
        .from('expense_groups')
        .update({ name, payer_id, items, total_amount })
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      const idx = this.expenses.findIndex(e => e.id === id)
      if (idx !== -1) this.expenses[idx] = data
      return data
    } else {
      const idx = this.expenses.findIndex(e => e.id === id)
      if (idx !== -1) {
        this.expenses[idx] = { ...this.expenses[idx], name, payer_id, items, total_amount }
        this.saveToLocal()
      }
    }
  }

  async deleteExpenseGroup(id) {
    if (supabase) {
      const group = this.expenses.find(g => g.id === id)
      if (group && group.items) {
        const urls = group.items.map(i => i.receipt_url).filter(Boolean)
        await this.deleteReceipts(urls)
      }

      const { error } = await supabase.from('expense_groups').delete().eq('id', id)
      if (error) throw error
      this.expenses = this.expenses.filter(e => e.id !== id)
    } else {
      this.expenses = this.expenses.filter(e => e.id !== id)
      this.saveToLocal()
    }
  }

  calculateSplits() {
    if (this.members.length === 0) return { total: 0, perPerson: 0, settlements: [] }

    const total = this.expenses.reduce((sum, exp) => sum + parseFloat(exp.total_amount), 0)
    const perPerson = total / this.members.length

    // Calculate balance for each member
    const balances = this.members.map(member => {
      const paid = this.expenses
        .filter(exp => exp.payer_id === member.id)
        .reduce((sum, exp) => sum + parseFloat(exp.total_amount), 0)
      return {
        id: member.id,
        name: member.name,
        balance: paid - perPerson
      }
    })

    const debtors = balances.filter(b => b.balance < -0.01).sort((a, b) => a.balance - b.balance)
    const creditors = balances.filter(b => b.balance > 0.01).sort((a, b) => b.balance - a.balance)

    const settlements = []
    let dIdx = 0
    let cIdx = 0

    while (dIdx < debtors.length && cIdx < creditors.length) {
      const debtor = debtors[dIdx]
      const creditor = creditors[cIdx]
      
      const amount = Math.min(-debtor.balance, creditor.balance)
      settlements.push({
        from: debtor.name,
        to: creditor.name,
        amount: Math.round(amount * 100) / 100
      })

      debtor.balance += amount
      creditor.balance -= amount

      if (Math.abs(debtor.balance) < 0.01) dIdx++
      if (Math.abs(creditor.balance) < 0.01) cIdx++
    }

    return { total, perPerson, settlements }
  }

  // Local fallback for quick testing without Supabase credentials
  createLocalTrip(name) {
    this.tripId = 'local-' + Date.now()
    this.tripName = name
    this.members = []
    this.expenses = []
    
    const history = this.getLocalHistory()
    history.push({ id: this.tripId, name: this.tripName, created_at: new Date().toISOString() })
    localStorage.setItem('trip-history', JSON.stringify(history))
    
    this.saveToLocal()
    return { id: this.tripId, name: this.tripName }
  }

  getLocalHistory() {
    const history = localStorage.getItem('trip-history')
    return history ? JSON.parse(history) : []
  }

  addLocalMember(name) {
    const member = { id: 'm-' + Date.now(), name }
    this.members.push(member)
    this.saveToLocal()
    return member
  }

  addLocalExpense(description, amount, payerId) {
    const expense = { id: 'e-' + Date.now(), description, amount, payer_id: payerId }
    this.expenses.push(expense)
    this.saveToLocal()
    return expense
  }

  saveToLocal() {
    const data = { tripId: this.tripId, name: this.tripName, members: this.members, expenses: this.expenses }
    localStorage.setItem(`trip-data-${this.tripId}`, JSON.stringify(data))
  }

  loadFromLocal(tripId) {
    const data = localStorage.getItem(`trip-data-${tripId}`)
    if (data) {
      const parsed = JSON.parse(data)
      this.tripId = parsed.tripId
      this.tripName = parsed.name
      this.members = parsed.members || []
      this.expenses = parsed.expenses || []
    }
    return this
  }

  async uploadReceipt(file) {
    if (!supabase) return null;
    const fileName = `public/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.]/g, '')}`
    const { data, error } = await supabase.storage.from('receipts').upload(fileName, file)
    if (error) throw error
    const { data: publicData } = supabase.storage.from('receipts').getPublicUrl(data.path)
    return publicData.publicUrl
  }

  async deleteReceipts(urls) {
    if (!supabase || !urls || urls.length === 0) return;
    const filePaths = urls.map(url => {
      // Tách lấy tên file từ public url
      const parts = url.split('/');
      const fileNameWithQuery = parts[parts.length - 1];
      return fileNameWithQuery.split('?')[0]; 
    }).filter(Boolean);

    if (filePaths.length > 0) {
      const { error } = await supabase.storage.from('receipts').remove(filePaths);
      if (error) console.error("Error deleting receipts", error);
    }
  }
}
